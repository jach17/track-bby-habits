"""Logs a stdout con el id de la petición en cada línea.

Formato `text` (legible en `docker compose logs`):
  2026-12-19T19:32:01.123Z INFO  rid=3f9a1c2b7d4e app.sync push space=… applied=3 stale=0
Formato `json` (una línea JSON por evento, para herramientas de logs).
Nunca se registran tokens, contraseñas ni cuerpos de petición; los correos van enmascarados.
"""

import json
import logging
import sys
from contextvars import ContextVar
from datetime import UTC, datetime

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")


class _RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_var.get()
        return True


def _timestamp(record: logging.LogRecord) -> str:
    return (
        datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    )


class TextFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        head = f"{_timestamp(record)} {record.levelname:<5} rid={record.request_id} {record.name}"
        line = f"{head} {record.getMessage()}"
        if record.exc_info:
            line += "\n" + self.formatException(record.exc_info)
        return line


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        data = {
            "ts": _timestamp(record),
            "level": record.levelname,
            "request_id": record.request_id,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        if record.exc_info:
            data["exc"] = self.formatException(record.exc_info)
        return json.dumps(data, ensure_ascii=False)


def configure_logging(level: str = "INFO", fmt: str = "text") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.addFilter(_RequestIdFilter())
    handler.setFormatter(JsonFormatter() if fmt == "json" else TextFormatter())
    handler.set_name("track-iktan")
    root = logging.getLogger()
    # Solo se reemplaza el handler propio (llamar dos veces no duplica líneas; respeta otros, p. ej. pytest).
    root.handlers[:] = [h for h in root.handlers if h.get_name() != "track-iktan"] + [handler]
    root.setLevel(level.upper())
    # uvicorn usa el mismo formato; su access log se reemplaza por el de RequestLoggingMiddleware.
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers[:] = []
        logging.getLogger(name).propagate = True
    logging.getLogger("uvicorn.access").disabled = True
    # Ruido de librerías: solo advertencias.
    for name in ("httpx", "httpcore", "sqlalchemy.engine"):
        logging.getLogger(name).setLevel(logging.WARNING)


def mask_email(email: str) -> str:
    """ana.lopez@gmail.com -> an***@gmail.com (suficiente para rastrear sin exponer el correo)."""
    local, _, domain = email.partition("@")
    return f"{local[:2]}***@{domain}" if domain else "***"


def kv(**fields: object) -> str:
    """Campos clave=valor para el mensaje; omite los None."""
    return " ".join(f"{k}={v}" for k, v in fields.items() if v is not None)
