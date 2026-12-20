"""Middleware ASGI: id de petición + una línea de log por petición (reemplaza el access log de uvicorn).

Es ASGI puro (no BaseHTTPMiddleware) para que el contexto del id se comparta con el resto de la petición
y para leer `scope["state"]`, donde la autenticación deja el usuario y el espacio.
"""

import logging
import re
import time
import uuid

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.logging_config import kv, request_id_var

log = logging.getLogger("app.http")

_VALID_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_QUIET_PATHS = {"/health"}  # healthchecks de Docker: solo en DEBUG


class RequestLoggingMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        incoming = headers.get("x-request-id", "")
        # nginx manda $request_id; si no viene (o no es seguro de registrar) se genera uno.
        rid = incoming if _VALID_ID.match(incoming) else uuid.uuid4().hex[:12]
        token = request_id_var.set(rid)
        scope.setdefault("state", {})
        started = time.perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message).append("X-Request-ID", rid)
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        except Exception:
            log.exception("error no controlado %s", kv(method=scope["method"], path=scope["path"]))
            raise
        finally:
            self._log(scope, headers, status, (time.perf_counter() - started) * 1000)
            request_id_var.reset(token)

    @staticmethod
    def _log(scope: Scope, headers: Headers, status: int, ms: float) -> None:
        path = scope["path"]
        query = scope.get("query_string", b"").decode("latin-1")
        state = scope.get("state", {})
        client = scope.get("client")
        fields = kv(
            method=scope["method"],
            path=f"{path}?{query}" if query else path,
            status=status,
            ms=f"{ms:.0f}",
            ip=client[0] if client else None,
            user=state.get("user_id"),
            space=state.get("space_id"),
        )
        if scope["method"] == "OPTIONS" and status >= 400:
            # Preflight de CORS rechazado: qué origen y qué headers pidió el navegador/WebView.
            fields += " " + kv(
                origin=headers.get("origin"),
                requested_headers=headers.get("access-control-request-headers"),
                requested_method=headers.get("access-control-request-method"),
            )
        if path in _QUIET_PATHS and status < 400:
            level = logging.DEBUG
        elif status >= 500:
            level = logging.ERROR
        elif status >= 400:
            level = logging.WARNING
        else:
            level = logging.INFO
        log.log(level, "http %s", fields)
