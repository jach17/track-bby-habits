"""Requiere Postgres con el esquema de Liquibase aplicado:
docker compose up -d db migrations
DATABASE_URL=postgresql+asyncpg://...@localhost:5432/iktan .venv/bin/pytest -m integration
"""

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.database import create_engine, create_sessionmaker
from app.adapters.postgres.models import SpaceRow, UserRow
from app.adapters.postgres.space_repository import SqlDeviceTokenRepository, SqlSpaceRepository
from app.adapters.postgres.sync_store import SqlSyncStore
from app.adapters.postgres.user_repository import SqlUserRepository
from app.domain.spaces import Invite
from app.domain.sync import ActivityEntry, ActivityType, Reminder, SyncBatch

pytestmark = pytest.mark.integration

T0 = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


@pytest.fixture
async def session() -> AsyncIterator[AsyncSession]:
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL no definido")
    engine = create_engine(url)
    maker = create_sessionmaker(engine)
    created: list = []
    async with maker() as s:
        s.info["created"] = created
        yield s
    async with maker() as s:  # limpieza: usuarios y luego sus espacios personales (CASCADE a los datos)
        await s.execute(delete(UserRow).where(UserRow.id.in_(created)))
        await s.execute(delete(SpaceRow).where(SpaceRow.id.in_(created)))
        await s.commit()
    await engine.dispose()


async def new_user(session: AsyncSession):
    user = await SqlUserRepository(session).add(f"it-{uuid4().hex[:8]}@example.com", "hash")
    session.info["created"].append(user.id)
    return user


def entry(id_: str = "e1", **kw) -> ActivityEntry:
    base = dict(
        id=id_,
        type_id="default-nap",
        option=None,
        start=T0,
        end=T0 + timedelta(minutes=30),
        note=None,
        updated_at=T0,
    )
    return ActivityEntry(**{**base, **kw})


async def test_upsert_last_write_wins_and_revisions(session):
    user = await new_user(session)
    store = SqlSyncStore(session)
    t = ActivityType(
        id="default-nap", name="Siesta", icon="😴", mode="span", options=("Cuna",), updated_at=T0
    )
    r = Reminder(id="r1", name="Vitamina", interval_minutes=60, anchor=T0, updated_at=T0)

    first = await store.apply(user.id, SyncBatch((t,), (entry(),), (r,)))
    stale = await store.apply(
        user.id, SyncBatch(entries=(entry(note="viejo", updated_at=T0 - timedelta(1)),))
    )
    tie = await store.apply(user.id, SyncBatch(entries=(entry(note="empate"),)))
    newer = await store.apply(
        user.id, SyncBatch(entries=(entry(note="nuevo", updated_at=T0 + timedelta(1)),))
    )

    assert (first.revision, first.applied) == (1, 3)
    assert (stale.revision, stale.applied) == (1, 0)
    assert (tie.revision, tie.applied) == (1, 0)
    assert (newer.revision, newer.applied) == (2, 1)

    everything = await store.changes_since(user.id, 0, include_deleted=False)
    assert everything.revision == 2
    assert everything.activity_types[0].options == ("Cuna",)
    assert [e.note for e in everything.entries] == ["nuevo"]
    assert everything.reminders[0].interval_minutes == 60

    incremental = await store.changes_since(user.id, 1, include_deleted=True)
    assert [e.id for e in incremental.entries] == ["e1"]
    assert incremental.activity_types == ()


async def test_tombstones_and_user_isolation(session):
    ana, beto = await new_user(session), await new_user(session)
    store = SqlSyncStore(session)
    await store.apply(ana.id, SyncBatch(entries=(entry("a"), entry("b"))))
    await store.apply(beto.id, SyncBatch(entries=(entry("a", note="de beto"),)))  # mismo id, otro usuario

    await store.apply(ana.id, SyncBatch(entries=(entry("a", deleted=True, updated_at=T0 + timedelta(1)),)))

    current = await store.changes_since(ana.id, 0, include_deleted=False)
    assert [e.id for e in current.entries] == ["b"]
    since1 = await store.changes_since(ana.id, 1, include_deleted=True)
    assert [(e.id, e.deleted) for e in since1.entries] == [("a", True)]
    beto_view = await store.changes_since(beto.id, 0, include_deleted=False)
    assert [(e.id, e.note) for e in beto_view.entries] == [("a", "de beto")]


async def test_large_batch_is_chunked(session):
    user = await new_user(session)
    entries = tuple(entry(f"e{i}", start=T0 + timedelta(minutes=i)) for i in range(1200))

    result = await SqlSyncStore(session).apply(user.id, SyncBatch(entries=entries))

    assert result.applied == 1200
    assert len((await SqlSyncStore(session).changes_since(user.id, 0, False)).entries) == 1200


async def test_new_user_gets_personal_space(session):
    user = await new_user(session)
    assert user.space_id == user.id


async def test_join_moves_user_and_invite_is_single_use(session):
    ana, beto, carla = [await new_user(session) for _ in range(3)]
    spaces = SqlSpaceRepository(session)
    await spaces.add_invite(
        Invite(code="TSTAB2", space_id=ana.id, created_by=ana.id, expires_at=T0 + timedelta(1))
    )
    with pytest.raises(KeyError):
        await spaces.add_invite(Invite(code="TSTAB2", space_id=ana.id, created_by=ana.id, expires_at=T0))

    assert await spaces.join(beto.id, "TSTAB2", ana.id, T0) is True
    assert await spaces.join(carla.id, "TSTAB2", ana.id, T0) is False

    members = await spaces.members(ana.id)
    assert {m.user_id for m in members} == {ana.id, beto.id}
    assert (await spaces.get_invite("TSTAB2")).used_by == beto.id

    # Lo que sube Beto queda en el espacio de Ana; su espacio personal sigue intacto.
    store = SqlSyncStore(session)
    await store.apply(beto.id, SyncBatch(entries=(entry("personal-beto"),)))
    await store.apply(ana.id, SyncBatch(entries=(entry("compartido"),)))
    assert [e.id for e in (await store.changes_since(ana.id, 0, False)).entries] == ["compartido"]
    assert [e.id for e in (await store.changes_since(beto.id, 0, False)).entries] == ["personal-beto"]

    await spaces.set_space(beto.id, beto.id)
    assert {m.user_id for m in await spaces.members(ana.id)} == {ana.id}


async def test_device_tokens_by_space(session):
    ana, beto = [await new_user(session) for _ in range(2)]
    devices = SqlDeviceTokenRepository(session)
    await devices.upsert("tok-ana", ana.id, "android", T0)
    await devices.upsert("tok-beto", beto.id, "android", T0)
    assert await devices.tokens_for_space(ana.id) == ["tok-ana"]

    await SqlSpaceRepository(session).set_space(beto.id, ana.id)
    assert sorted(await devices.tokens_for_space(ana.id)) == ["tok-ana", "tok-beto"]

    await devices.upsert("tok-beto", ana.id, "android", T0)  # mismo teléfono, otra cuenta
    await devices.delete(["tok-ana"])
    assert await devices.tokens_for_space(ana.id) == ["tok-beto"]


async def test_apply_reports_previous_versions_for_notifications(session):
    user = await new_user(session)
    store = SqlSyncStore(session)
    open_span = entry("siesta", end=None)
    first = await store.apply(user.id, SyncBatch(entries=(open_span,)))
    assert [(c.before, c.after.id) for c in first.changes] == [(None, "siesta")]

    finished = entry("siesta", updated_at=T0 + timedelta(minutes=40))
    second = await store.apply(user.id, SyncBatch(entries=(finished,)))
    assert second.changes[0].before.end is None
    assert second.changes[0].after.end is not None

    stale = await store.apply(user.id, SyncBatch(entries=(entry("siesta", note="viejo"),)))
    assert stale.changes == ()


async def test_claim_due_reminders_once_per_cycle(session):
    user = await new_user(session)
    store = SqlSyncStore(session)
    r = Reminder(id="r1", name="Vitamina", interval_minutes=60, anchor=T0, updated_at=T0)
    await store.apply(user.id, SyncBatch(reminders=(r,)))

    assert await store.claim_due_reminders(T0 + timedelta(minutes=59)) == []
    claimed = await store.claim_due_reminders(T0 + timedelta(minutes=61))
    assert [(sid, rem.id) for sid, rem in claimed if sid == user.id] == [(user.id, "r1")]
    assert [x for x in await store.claim_due_reminders(T0 + timedelta(minutes=62)) if x[0] == user.id] == []

    # "Hecho": nueva ancla -> el siguiente vencimiento se vuelve a reclamar.
    done = Reminder(
        id="r1",
        name="Vitamina",
        interval_minutes=60,
        anchor=T0 + timedelta(minutes=70),
        updated_at=T0 + timedelta(minutes=70),
    )
    await store.apply(user.id, SyncBatch(reminders=(done,)))
    later = await store.claim_due_reminders(T0 + timedelta(minutes=131))
    assert [rem.anchor for sid, rem in later if sid == user.id] == [done.anchor]
