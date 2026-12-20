"""Firebase Cloud Messaging (API HTTP v1) con una cuenta de servicio, sin el SDK de firebase-admin.

El token OAuth se obtiene firmando un JWT con la llave privada de la cuenta de servicio (flujo
"JWT bearer" de Google) y se reutiliza hasta poco antes de expirar.
"""

import asyncio
import base64
import json
import logging
import time
from typing import Any

import httpx
import jwt

log = logging.getLogger(__name__)

_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
_GRANT = "urn:ietf:params:oauth:grant-type:jwt-bearer"
_MAX_CONCURRENCY = 10


def load_service_account(raw: str) -> dict[str, Any] | None:
    """Cuenta de servicio de Firebase: JSON en base64 (una línea en el .env) o el JSON tal cual.
    Vacío = sin push. Lanza ValueError con un mensaje claro si el valor no es válido."""
    value = raw.strip().strip("'\"")
    if not value:
        return None
    try:
        text = value if value.startswith("{") else base64.b64decode(value, validate=True).decode("utf-8")
        info = json.loads(text)
    except (ValueError, UnicodeDecodeError) as exc:  # binascii.Error y JSONDecodeError son ValueError
        hint = " (¿quedó el comando $(base64 ...) literal en el .env?)" if "$(" in value else ""
        raise ValueError(f"FIREBASE_SERVICE_ACCOUNT_B64 no es un JSON en base64 válido{hint}") from exc
    if not isinstance(info, dict):
        raise ValueError("FIREBASE_SERVICE_ACCOUNT_B64 debe contener un objeto JSON")
    missing = {"project_id", "client_email", "private_key"} - info.keys()
    if missing:
        raise ValueError(f"Cuenta de servicio de Firebase incompleta: faltan {sorted(missing)}")
    return info


class FcmMessenger:
    def __init__(self, service_account: dict[str, Any], http: httpx.AsyncClient | None = None) -> None:
        self._sa = service_account
        self._token_uri = service_account.get("token_uri", "https://oauth2.googleapis.com/token")
        self._send_url = (
            f"https://fcm.googleapis.com/v1/projects/{service_account['project_id']}/messages:send"
        )
        self._http = http or httpx.AsyncClient(timeout=10)
        self._access_token: str | None = None
        self._expires_at = 0.0
        self._lock = asyncio.Lock()

    async def send(self, tokens: list[str], data: dict[str, str]) -> list[str]:
        """Mensaje solo de datos: la app (código nativo) decide si muestra una notificación según `type`.
        Prioridad alta para que llegue al momento aunque la app esté cerrada o el teléfono en reposo."""
        access = await self._token()
        sem = asyncio.Semaphore(_MAX_CONCURRENCY)

        async def one(token: str) -> str | None:
            async with sem:
                res = await self._http.post(
                    self._send_url,
                    headers={"Authorization": f"Bearer {access}"},
                    json={
                        "message": {
                            "token": token,
                            "data": data,
                            "android": {
                                "priority": "high",
                                # Solo los "hay cambios" se colapsan; cada notificación visible es distinta.
                                **({"collapse_key": "sync"} if data.get("type") == "sync" else {}),
                            },
                        }
                    },
                )
            if res.is_success:
                return None
            if _is_invalid_token(res):
                return token
            log.warning("FCM rechazó el envío (%s): %s", res.status_code, res.text[:300])
            return None

        results = await asyncio.gather(*(one(t) for t in tokens))
        return [t for t in results if t is not None]

    async def _token(self) -> str:
        async with self._lock:
            if self._access_token and time.time() < self._expires_at - 60:
                return self._access_token
            now = int(time.time())
            assertion = jwt.encode(
                {
                    "iss": self._sa["client_email"],
                    "scope": _SCOPE,
                    "aud": self._token_uri,
                    "iat": now,
                    "exp": now + 3600,
                },
                self._sa["private_key"],
                algorithm="RS256",
                headers={"kid": self._sa.get("private_key_id", "")},
            )
            res = await self._http.post(self._token_uri, data={"grant_type": _GRANT, "assertion": assertion})
            res.raise_for_status()
            body = res.json()
            self._access_token = body["access_token"]
            self._expires_at = time.time() + int(body.get("expires_in", 3600))
            return self._access_token

    async def aclose(self) -> None:
        await self._http.aclose()


def _is_invalid_token(res: httpx.Response) -> bool:
    """404 UNREGISTERED: la app se desinstaló o el token rotó. 400 por token mal formado."""
    if res.status_code == 404:
        return True
    if res.status_code == 400:
        try:
            details = res.json().get("error", {}).get("details", [])
        except ValueError:
            return False
        return any(d.get("errorCode") in {"INVALID_ARGUMENT", "UNREGISTERED"} for d in details)
    return False
