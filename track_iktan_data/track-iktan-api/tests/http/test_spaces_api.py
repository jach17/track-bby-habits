from datetime import timedelta
from uuid import UUID

import pytest

from tests.http.test_sync_api import ENTRY

ANA = {"email": "ana@example.com", "password": "secreto123"}
BETO = {"email": "beto@example.com", "password": "secreto123"}
CARLA = {"email": "carla@example.com", "password": "secreto123"}


async def login(client, creds) -> dict[str, str]:
    await client.post("/auth/register", json=creds)
    token = (await client.post("/auth/login", json=creds)).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def ana(client):
    return await login(client, ANA)


@pytest.fixture
async def beto(client):
    return await login(client, BETO)


async def invite_code(client, headers) -> str:
    res = await client.post("/spaces/invites", headers=headers)
    assert res.status_code == 201
    return res.json()["code"]


async def test_shared_space_both_accounts_see_and_edit_the_same_data(client, ana, beto, notifier):
    await client.post("/sync/push", json={"entries": [{**ENTRY, "id": "de-beto"}]}, headers=beto)
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=ana)

    code = await invite_code(client, ana)
    joined = await client.post("/spaces/join", json={"code": code.lower()}, headers=beto)
    assert joined.status_code == 200
    body = joined.json()
    assert body["is_shared"] is True
    assert body["i_am_owner"] is False
    assert [(m["email"], m["is_owner"], m["is_me"]) for m in body["members"]] == [
        ("ana@example.com", True, False),
        ("beto@example.com", False, True),
    ]

    # Beto ahora ve los datos de Ana (no los suyos) y lo que sube lo ve Ana.
    pulled = (await client.get("/sync/pull", headers=beto)).json()
    assert [e["id"] for e in pulled["entries"]] == [ENTRY["id"]]
    edited = {**ENTRY, "note": "editado por Beto", "updated_at": "2026-12-01T11:00:00-06:00"}
    pushed = await client.post(
        "/sync/push", json={"entries": [edited]}, headers={**beto, "X-Device-Token": "tel-beto"}
    )
    assert pushed.json()["applied"] == 1
    ana_view = (await client.get("/sync/pull", headers=ana)).json()
    assert ana_view["entries"][0]["note"] == "editado por Beto"
    assert ana_view["space_id"] == pulled["space_id"]

    # Se avisó al espacio compartido, excluyendo al teléfono que subió el cambio.
    assert notifier.calls[-1] == (UUID(ana_view["space_id"]), "tel-beto")


async def test_push_from_a_device_of_the_old_space_is_rejected(client, ana, beto):
    old_space = (await client.get("/sync/pull", headers=beto)).json()["space_id"]
    await client.post("/spaces/join", json={"code": await invite_code(client, ana)}, headers=beto)

    res = await client.post("/sync/push", json={"space_id": old_space, "entries": [ENTRY]}, headers=beto)

    assert res.status_code == 409
    ana_view = (await client.get("/sync/pull", headers=ana)).json()
    assert ana_view["entries"] == []


async def test_leaving_returns_to_personal_data(client, ana, beto):
    await client.post("/sync/push", json={"entries": [{**ENTRY, "id": "de-beto"}]}, headers=beto)
    await client.post("/spaces/join", json={"code": await invite_code(client, ana)}, headers=beto)

    left = await client.post("/spaces/leave", headers=beto)

    assert left.status_code == 200
    assert left.json()["is_shared"] is False
    pulled = (await client.get("/sync/pull", headers=beto)).json()
    assert [e["id"] for e in pulled["entries"]] == ["de-beto"]


async def test_owner_removes_member_and_cannot_leave_own_space(client, ana, beto):
    await client.post("/spaces/join", json={"code": await invite_code(client, ana)}, headers=beto)
    beto_id = next(
        m["user_id"]
        for m in (await client.get("/spaces/current", headers=ana)).json()["members"]
        if not m["is_me"]
    )

    assert (await client.post("/spaces/leave", headers=ana)).status_code == 409
    assert (await client.delete(f"/spaces/members/{beto_id}", headers=beto)).status_code == 403

    res = await client.delete(f"/spaces/members/{beto_id}", headers=ana)
    assert res.status_code == 200
    assert res.json()["is_shared"] is False
    assert (await client.get("/spaces/current", headers=beto)).json()["is_shared"] is False


async def test_invite_is_single_use_and_expires(client, ana, beto, clock):
    code = await invite_code(client, ana)
    carla = await login(client, CARLA)
    assert (await client.post("/spaces/join", json={"code": code}, headers=beto)).status_code == 200
    used = await client.post("/spaces/join", json={"code": code}, headers=carla)
    assert used.status_code == 400
    assert used.json()["detail"] == "El código no es válido o ya expiró."

    late = await invite_code(client, ana)
    clock.current += timedelta(hours=25)
    assert (await client.post("/spaces/join", json={"code": late}, headers=carla)).status_code == 400


async def test_cannot_join_own_space(client, ana):
    res = await client.post("/spaces/join", json={"code": await invite_code(client, ana)}, headers=ana)
    assert res.status_code == 409


async def test_device_registration(client, ana, devices):
    body = {"token": "x" * 40, "platform": "android"}
    assert (await client.put("/devices", json=body, headers=ana)).status_code == 204
    assert list(devices.tokens) == ["x" * 40]
    assert (await client.post("/devices/unregister", json=body, headers=ana)).status_code == 204
    assert devices.tokens == {}


async def test_no_notification_when_nothing_changed(client, ana, notifier):
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=ana)
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=ana)  # mismo lote: stale
    assert len(notifier.calls) == 1


async def test_push_hands_applied_changes_and_actor_to_the_notifier(client, ana, notifier):
    await client.post("/sync/push", json={"entries": [ENTRY]}, headers=ana)
    changes, actor = notifier.changes[-1]
    assert actor == "ana@example.com"
    assert [c.after.id for c in changes] == [ENTRY["id"]]
    assert changes[0].before is None
