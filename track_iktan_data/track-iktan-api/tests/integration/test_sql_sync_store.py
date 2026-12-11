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
from app.adapters.postgres.models import UserRow
from app.adapters.postgres.sync_store import SqlSyncStore
from app.adapters.postgres.user_repository import SqlUserRepository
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
    async with maker() as s:  # limpieza: el CASCADE borra los datos sincronizados
        await s.execute(delete(UserRow).where(UserRow.id.in_(created)))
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
