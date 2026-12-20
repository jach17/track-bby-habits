import logging

import pytest
from httpx import ASGITransport, AsyncClient

from tests.http.test_sync_api import ENTRY

ORIGIN = "http://localhost:8100"  # permitido en el fixture `settings`


@pytest.fixture
async def auth(client) -> dict[str, str]:
    creds = {"email": "ana.lopez@example.com", "password": "secreto123"}
    await client.post("/auth/register", json=creds)
    token = (await client.post("/auth/login", json=creds)).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def http_lines(caplog) -> list[logging.LogRecord]:
    return [r for r in caplog.records if r.name == "app.http"]


async def test_cors_preflight_allows_device_token_header(client):
    """Regresión: /sync/push manda X-Device-Token; sin permitirlo el preflight daba 400 (no subía nada)."""
    res = await client.options(
        "/sync/push",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,x-app-key,x-device-token",
        },
    )
    assert res.status_code == 200
    assert "x-device-token" in res.headers["access-control-allow-headers"].lower()


async def test_rejected_preflight_logs_origin_and_requested_headers(client, caplog):
    caplog.set_level(logging.INFO)
    res = await client.options(
        "/sync/push",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-otro-header",
        },
    )
    assert res.status_code == 400
    line = http_lines(caplog)[-1]
    assert line.levelno == logging.WARNING
    msg = line.getMessage()
    assert f"origin={ORIGIN}" in msg
    assert "requested_headers=x-otro-header" in msg


async def test_every_response_carries_a_request_id_and_honors_the_incoming_one(client):
    generated = await client.get("/health")
    assert len(generated.headers["X-Request-ID"]) == 12

    forwarded = await client.get("/health", headers={"X-Request-ID": "nginx-abc123"})
    assert forwarded.headers["X-Request-ID"] == "nginx-abc123"

    unsafe = await client.get("/health", headers={"X-Request-ID": "x\ny=inyectado"})
    assert unsafe.headers["X-Request-ID"] != "x\ny=inyectado"


async def test_request_line_has_user_space_and_all_logs_share_the_request_id(client, auth, caplog):
    caplog.set_level(logging.INFO)
    res = await client.post("/sync/push", json={"entries": [ENTRY]}, headers=auth)
    rid = res.headers["X-Request-ID"]

    records = [r for r in caplog.records if getattr(r, "request_id", None) == rid]
    by_logger = {r.name: r.getMessage() for r in records}
    assert "applied=1" in by_logger["app.sync"]
    assert "entries=1" in by_logger["app.sync"]
    request_line = by_logger["app.http"]
    assert "method=POST path=/sync/push status=200" in request_line
    assert "user=" in request_line
    assert "space=" in request_line


async def test_logs_never_contain_secrets(client, caplog):
    caplog.set_level(logging.DEBUG)
    creds = {"email": "ana.lopez@example.com", "password": "secreto123"}
    await client.post("/auth/register", json=creds)
    token = (await client.post("/auth/login", json=creds)).json()["access_token"]
    await client.post("/auth/login", json={**creds, "password": "incorrecta"})

    text = "\n".join(r.getMessage() for r in caplog.records)
    assert "secreto123" not in text
    assert token not in text
    assert "ana.lopez@example.com" not in text
    assert "an***@example.com" in text  # correo enmascarado
    assert "login fallido" in text


async def test_healthcheck_is_debug_only(client, caplog):
    caplog.set_level(logging.INFO)
    await client.get("/health")
    assert http_lines(caplog) == []


async def test_unhandled_error_is_logged_with_traceback_and_request_id(app, caplog):
    async def boom() -> None:
        raise RuntimeError("falla de prueba")

    app.add_api_route("/boom", boom)
    caplog.set_level(logging.INFO)
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        res = await c.get("/boom", headers={"X-Request-ID": "rid-boom"})

    assert res.status_code == 500
    errors = [r for r in caplog.records if r.levelno == logging.ERROR and r.request_id == "rid-boom"]
    assert any(r.exc_info and "falla de prueba" in str(r.exc_info[1]) for r in errors)
    assert any("status=500" in r.getMessage() for r in errors)
