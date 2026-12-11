from dataclasses import replace
from datetime import timedelta
from uuid import uuid4

import pytest

from app.application.sync import MAX_CLOCK_SKEW, PullChanges, PushChanges
from app.domain.sync import ActivityEntry, ActivityType, Reminder, SyncBatch
from tests.fakes import FixedClock, InMemorySyncStore

CLOCK = FixedClock()
T0 = CLOCK.current - timedelta(hours=1)
USER = uuid4()


def a_type(**kw) -> ActivityType:
    base = ActivityType(id="default-nap", name="Siesta", icon="😴", mode="span", options=(), updated_at=T0)
    return replace(base, **kw)


def an_entry(**kw) -> ActivityEntry:
    base = ActivityEntry(
        id="e1",
        type_id="default-nap",
        option=None,
        start=T0,
        end=T0 + timedelta(minutes=30),
        note=None,
        updated_at=T0,
    )
    return replace(base, **kw)


def a_reminder(**kw) -> Reminder:
    base = Reminder(id="r1", name="Vitamina", interval_minutes=180, anchor=T0, updated_at=T0)
    return replace(base, **kw)


@pytest.fixture
def store() -> InMemorySyncStore:
    return InMemorySyncStore()


@pytest.fixture
def push(store) -> PushChanges:
    return PushChanges(store, CLOCK)


class TestPushChanges:
    async def test_applies_all_record_kinds(self, push):
        r = await push.execute(USER, SyncBatch((a_type(),), (an_entry(),), (a_reminder(),)))

        assert (r.revision, r.applied, r.stale, r.rejected) == (1, 3, 0, ())

    async def test_resending_same_batch_is_idempotent(self, push):
        batch = SyncBatch((a_type(),), (an_entry(),))
        await push.execute(USER, batch)

        again = await push.execute(USER, batch)

        assert (again.revision, again.applied, again.stale) == (1, 0, 2)

    async def test_newer_write_wins_and_older_is_stale(self, push, store):
        await push.execute(
            USER, SyncBatch(entries=(an_entry(note="v2", updated_at=T0 + timedelta(minutes=5)),))
        )

        older = await push.execute(USER, SyncBatch(entries=(an_entry(note="v1", updated_at=T0),)))
        newer = await push.execute(
            USER, SyncBatch(entries=(an_entry(note="v3", updated_at=T0 + timedelta(minutes=9)),))
        )

        assert older.stale == 1
        assert newer.applied == 1
        changes = await store.changes_since(USER, 0, include_deleted=True)
        assert [e.note for e in changes.entries] == ["v3"]

    async def test_duplicate_ids_in_batch_keep_latest(self, push, store):
        batch = SyncBatch(
            entries=(
                an_entry(note="nuevo", updated_at=T0 + timedelta(minutes=1)),
                an_entry(note="viejo", updated_at=T0),
            )
        )

        r = await push.execute(USER, batch)

        assert (r.applied, r.stale) == (1, 0)
        assert store.applied_batches[-1].entries[0].note == "nuevo"

    async def test_future_timestamps_are_clamped_to_now(self, push, store):
        future = CLOCK.current + MAX_CLOCK_SKEW + timedelta(seconds=1)
        await push.execute(USER, SyncBatch(entries=(an_entry(updated_at=future),)))

        assert store.applied_batches[-1].entries[0].updated_at == CLOCK.current

    async def test_small_future_skew_is_tolerated(self, push, store):
        near = CLOCK.current + MAX_CLOCK_SKEW
        await push.execute(USER, SyncBatch(entries=(an_entry(updated_at=near),)))

        assert store.applied_batches[-1].entries[0].updated_at == near

    @pytest.mark.parametrize(
        ("batch", "kind", "reason"),
        [
            (SyncBatch(activity_types=(a_type(name="  "),)), "activity_type", "El nombre es obligatorio."),
            (SyncBatch(activity_types=(a_type(icon=""),)), "activity_type", "El icono es obligatorio."),
            (SyncBatch(activity_types=(a_type(options=("Pecho", "pecho ")),)), "activity_type", "repetida"),
            (SyncBatch(activity_types=(a_type(options=("",)),)), "activity_type", "vacías"),
            (SyncBatch(entries=(an_entry(end=T0 - timedelta(minutes=1)),)), "entry", "anterior al inicio"),
            (SyncBatch(reminders=(a_reminder(interval_minutes=0),)), "reminder", "al menos 1 minuto"),
            (SyncBatch(reminders=(a_reminder(name=""),)), "reminder", "obligatorio"),
        ],
    )
    async def test_invalid_records_are_rejected_without_blocking_the_rest(self, push, batch, kind, reason):
        batch = replace(batch, entries=(*batch.entries, an_entry(id="ok")))

        r = await push.execute(USER, batch)

        assert len(r.rejected) == 1
        assert r.rejected[0].kind == kind
        assert reason in r.rejected[0].reason
        assert r.applied == 1  # la entrada válida sí se guardó

    async def test_tombstones_skip_content_validation(self, push):
        r = await push.execute(USER, SyncBatch(activity_types=(a_type(name="", deleted=True),)))

        assert r.rejected == ()
        assert r.applied == 1

    async def test_empty_batch_does_not_bump_revision(self, push):
        await push.execute(USER, SyncBatch(entries=(an_entry(),)))

        r = await push.execute(USER, SyncBatch())

        assert (r.revision, r.applied, r.stale) == (1, 0, 0)


class TestPullChanges:
    async def test_first_pull_returns_current_state_without_tombstones(self, push, store):
        await push.execute(
            USER, SyncBatch(entries=(an_entry(id="vivo"), an_entry(id="borrado", deleted=True)))
        )

        c = await PullChanges(store).execute(USER, since=0)

        assert [e.id for e in c.entries] == ["vivo"]
        assert c.revision == 1

    async def test_incremental_pull_includes_tombstones_after_since(self, push, store):
        await push.execute(USER, SyncBatch(entries=(an_entry(id="a"),)))
        await push.execute(
            USER, SyncBatch(entries=(an_entry(id="a", deleted=True, updated_at=T0 + timedelta(1)),))
        )

        c = await PullChanges(store).execute(USER, since=1)

        assert [(e.id, e.deleted) for e in c.entries] == [("a", True)]
        assert c.revision == 2

    async def test_pull_is_scoped_to_user(self, push, store):
        await push.execute(USER, SyncBatch(entries=(an_entry(),)))

        c = await PullChanges(store).execute(uuid4(), since=0)

        assert (c.revision, c.entries) == (0, ())
