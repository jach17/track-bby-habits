import base64
import json
from urllib.parse import parse_qs

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.adapters.push.fcm_messenger import FcmMessenger, load_service_account

KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PEM = KEY.private_bytes(
    serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
).decode()
SA = {
    "project_id": "track-iktan-data",
    "client_email": "push@track-iktan-data.iam.gserviceaccount.com",
    "private_key": PEM,
    "private_key_id": "kid-1",
    "token_uri": "https://oauth2.googleapis.com/token",
}


def transport(calls: list[httpx.Request], fcm_status: dict[str, int]):
    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if req.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "ya29.token", "expires_in": 3600})
        token = json.loads(req.content)["message"]["token"]
        status = fcm_status.get(token, 200)
        if status == 404:
            return httpx.Response(
                404, json={"error": {"status": "NOT_FOUND", "details": [{"errorCode": "UNREGISTERED"}]}}
            )
        return httpx.Response(status, json={"name": "projects/x/messages/1"})

    return httpx.MockTransport(handler)


async def test_sends_data_only_message_and_reports_unregistered_tokens():
    calls: list[httpx.Request] = []
    http = httpx.AsyncClient(transport=transport(calls, {"viejo": 404}))
    messenger = FcmMessenger(SA, http)

    invalid = await messenger.send(["tel-1", "viejo"], {"type": "sync"})
    await messenger.send(
        ["tel-1"], {"type": "entry_logged", "title": "🤱 Pecho", "body": "Registrado por ana"}
    )

    assert invalid == ["viejo"]
    oauth = [c for c in calls if c.url.host == "oauth2.googleapis.com"]
    assert len(oauth) == 1  # el token OAuth se reutiliza
    assertion = parse_qs(oauth[0].content.decode())["assertion"][0]
    claims = jwt.decode(assertion, KEY.public_key(), algorithms=["RS256"], audience=SA["token_uri"])
    assert claims["iss"] == SA["client_email"]
    assert claims["scope"] == "https://www.googleapis.com/auth/firebase.messaging"

    sends = [json.loads(c.content)["message"] for c in calls if c.url.host == "fcm.googleapis.com"]
    first = next(c for c in calls if c.url.host == "fcm.googleapis.com")
    assert first.url.path == "/v1/projects/track-iktan-data/messages:send"
    assert first.headers["Authorization"] == "Bearer ya29.token"
    assert sends[0]["data"] == {"type": "sync"}
    assert sends[0]["android"] == {"priority": "high", "collapse_key": "sync"}
    # Visible: solo datos (la app nativa la muestra) y sin colapsar con otras.
    assert sends[-1]["data"]["type"] == "entry_logged"
    assert sends[-1]["android"] == {"priority": "high"}
    assert all("notification" not in m for m in sends)


def test_load_service_account_from_base64():
    assert load_service_account("") is None
    assert (
        load_service_account(base64.b64encode(json.dumps(SA).encode()).decode())["project_id"]
        == "track-iktan-data"
    )
    with pytest.raises(ValueError, match="private_key"):
        load_service_account(
            base64.b64encode(json.dumps({"project_id": "x", "client_email": "y"}).encode()).decode()
        )


def test_load_service_account_accepts_raw_json_and_quotes():
    raw = json.dumps(SA)
    assert load_service_account(raw)["client_email"] == SA["client_email"]
    b64 = base64.b64encode(raw.encode()).decode()
    assert load_service_account(f'"{b64}"')["project_id"] == "track-iktan-data"


def test_load_service_account_rejects_literal_shell_command_with_clear_message():
    with pytest.raises(ValueError, match=r"comando \$\(base64"):
        load_service_account("$(base64 -i clave.json | tr -d '\\n')")


def test_bad_firebase_key_does_not_prevent_startup(settings, caplog):
    from app.main import create_app

    app = create_app(settings.model_copy(update={"firebase_service_account_b64": "$(base64 -i clave.json)"}))
    assert app.state.push_messenger is None
    assert "Avisos push desactivados" in caplog.text
