import pytest

TYPE = {
    "id": "default-nap",
    "name": "Siesta",
    "icon": "😴",
    "mode": "span",
    "options": [],
    "updated_at": "2026-12-01T10:00:00Z",
}
ENTRY = {
    "id": "3f2c8e1a-5b7d-4c9e-8f1a-2b3c4d5e6f70",
    "type_id": "default-nap",
    "option": None,
    "start": "2026-12-01T09:00:00-06:00",
    "end": "2026-12-01T10:30:00-06:00",
    "note": "tranquila",
    "updated_at": "2026-12-01T10:30:00-06:00",
}
REMINDER = {
    "id": "r-1",
    "name": "Vitamina D",
    "interval_minutes": 1440,
    "anchor": "2026-12-01T08:00:00Z",
    "updated_at": "2026-12-01T08:00:00Z",
}


@pytest.fixture
async def auth(client) -> dict[str, str]:
    creds = {"email": "ana@example.com", "password": "secreto123"}
    await client.post("/auth/register", json=creds)
    token = (await client.post("/auth/login", json=creds)).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


async def test_push_then_pull_roundtrip(client, auth):
    pushed = await client.post(
        "/sync/push",
        json={"activity_types": [TYPE], "entries": [ENTRY], "reminders": [REMINDER]},
        headers=auth,
    )
    assert pushed.status_code == 200
    assert pushed.json() == {"revision": 1, "applied": 3, "stale": 0, "rejected": []}

    pulled = await client.get("/sync/pull", headers=auth)

    assert pulled.status_code == 200
    body = pulled.json()
    assert body["revision"] == 1
    assert body["activity_types"][0] == {**TYPE, "deleted": False}
    entry = body["entries"][0]
    assert entry["start"] == "2026-12-01T09:00:00-06:00"
    assert entry["note"] == "tranquila"
    assert body["reminders"][0]["interval_minutes"] == 1440


async def test_push_reports_rejected_and_stale(client, auth):
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=auth)
    bad = {**ENTRY, "id": "malo", "end": "2026-12-01T08:00:00-06:00"}

    res = await client.post("/sync/push", json={"entries": [ENTRY, bad]}, headers=auth)

    assert res.json()["stale"] == 1
    assert res.json()["rejected"] == [
        {"kind": "entry", "id": "malo", "reason": "El fin no puede ser anterior al inicio."}
    ]


async def test_incremental_pull_with_since(client, auth):
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=auth)
    tomb = {**ENTRY, "deleted": True, "updated_at": "2026-12-01T11:00:00-06:00"}
    await client.post("/sync/push", json={"entries": [tomb]}, headers=auth)

    since1 = (await client.get("/sync/pull", params={"since": 1}, headers=auth)).json()
    since2 = (await client.get("/sync/pull", params={"since": 2}, headers=auth)).json()

    assert [e["deleted"] for e in since1["entries"]] == [True]
    assert since2["entries"] == []
    assert since2["revision"] == 2


@pytest.mark.parametrize(
    "payload",
    [
        {"entries": [{**ENTRY, "start": "2026-12-01T09:00:00"}]},  # sin zona horaria
        {"entries": [{**ENTRY, "updated_at": None}]},
        {"entries": [{**ENTRY, "id": "con espacios"}]},
        {"entries": [{**ENTRY, "id": "x" * 65}]},
        {"activity_types": [{**TYPE, "mode": "otro"}]},
        {"reminders": [{**REMINDER, "interval_minutes": "mucho"}]},
    ],
)
async def test_invalid_payload_is_422(client, auth, payload):
    res = await client.post("/sync/push", json=payload, headers=auth)
    assert res.status_code == 422


async def test_negative_since_is_422(client, auth):
    res = await client.get("/sync/pull", params={"since": -1}, headers=auth)
    assert res.status_code == 422


@pytest.mark.parametrize(("method", "path"), [("post", "/sync/push"), ("get", "/sync/pull")])
async def test_sync_requires_bearer(client, method, path):
    res = await client.request(method.upper(), path, json={} if method == "post" else None)
    assert res.status_code == 401


async def test_sync_requires_app_key(client, auth):
    res = await client.get("/sync/pull", headers={**auth, "X-App-Key": "otra"})
    assert res.status_code == 401


async def test_users_do_not_see_each_other(client, auth):
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=auth)
    other = {"email": "beto@example.com", "password": "secreto123"}
    await client.post("/auth/register", json=other)
    token = (await client.post("/auth/login", json=other)).json()["access_token"]

    res = await client.get("/sync/pull", headers={"Authorization": f"Bearer {token}"})
    mine = (await client.get("/sync/pull", headers=auth)).json()

    body = res.json()
    assert body.pop("space_id") != mine["space_id"]  # cada cuenta tiene su espacio personal
    assert body == {"revision": 0, "activity_types": [], "entries": [], "reminders": []}
