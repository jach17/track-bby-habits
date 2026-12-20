from datetime import UTC, datetime, timedelta

from app.application.spaces import BuildChangeNotifications, NotifyDueReminders
from app.domain.notifications import EntryLogged, ReminderDone, detect_events
from app.domain.sync import ActivityEntry, ActivityType, AppliedChange, Reminder, SyncBatch
from tests.fakes import (
    FakeMessenger,
    FixedClock,
    InMemoryDeviceTokenRepository,
    InMemorySyncStore,
    InMemoryUserRepository,
)

NOW = datetime(2026, 12, 19, 20, 0, tzinfo=UTC)
MIN = timedelta(minutes=1)


def entry(id_="e1", start=NOW, end=NOW, deleted=False, type_id="default-breast") -> ActivityEntry:
    return ActivityEntry(
        id=id_, type_id=type_id, option=None, start=start, end=end, note=None, updated_at=NOW, deleted=deleted
    )


def reminder(anchor=NOW, interval=60, deleted=False, id_="r1") -> Reminder:
    return Reminder(
        id=id_,
        name="Vitamina D",
        interval_minutes=interval,
        anchor=anchor,
        updated_at=anchor,
        deleted=deleted,
    )


class TestDetectEvents:
    def test_tap_on_a_category_is_notified(self):
        assert detect_events([AppliedChange(None, entry())], NOW) == [EntryLogged(entry())]

    def test_old_entries_from_first_sync_or_csv_import_are_not(self):
        old = entry(start=NOW - timedelta(days=3), end=NOW - timedelta(days=3))
        assert detect_events([AppliedChange(None, old)], NOW) == []

    def test_span_counts_when_it_ends_not_when_it_starts(self):
        started = entry(start=NOW - 40 * MIN, end=None)
        finished = entry(start=NOW - 40 * MIN, end=NOW)
        assert detect_events([AppliedChange(None, started)], NOW) == []
        assert detect_events([AppliedChange(started, finished)], NOW) == [EntryLogged(finished)]

    def test_editing_or_deleting_an_existing_entry_is_not_notified(self):
        done = entry()
        assert detect_events([AppliedChange(done, entry(start=NOW - 5 * MIN, end=NOW - 5 * MIN))], NOW) == []
        assert detect_events([AppliedChange(done, entry(deleted=True))], NOW) == []

    def test_reminder_marked_done_moves_the_anchor_to_now(self):
        before = reminder(anchor=NOW - 2 * timedelta(hours=1))
        after = reminder(anchor=NOW)
        assert detect_events([AppliedChange(before, after)], NOW) == [ReminderDone(after)]

    def test_creating_or_renaming_a_reminder_is_not_done(self):
        assert detect_events([AppliedChange(None, reminder())], NOW) == []
        same_anchor = reminder(interval=120)
        assert detect_events([AppliedChange(reminder(), same_anchor)], NOW) == []


async def test_change_notifications_name_the_category_and_the_actor():
    store = InMemorySyncStore()
    space = NOW  # cualquier valor hashable sirve de id en el fake
    pecho = ActivityType(
        id="default-breast", name="Pecho", icon="🤱", mode="instant", options=(), updated_at=NOW
    )
    siesta = ActivityType(id="nap", name="Siesta", icon="😴", mode="span", options=(), updated_at=NOW)
    await store.apply(space, SyncBatch(activity_types=(pecho, siesta)))

    nap_done = entry("n1", start=NOW - 45 * MIN, end=NOW, type_id="nap")
    done = (reminder(anchor=NOW - timedelta(hours=2)), reminder(anchor=NOW))
    messages = await BuildChangeNotifications(store).execute(
        space,
        [AppliedChange(None, entry()), AppliedChange(None, nap_done), AppliedChange(*done)],
        "ana.lopez@example.com",
        NOW,
    )

    assert [(m["type"], m["title"], m["body"]) for m in messages] == [
        ("entry_logged", "🤱 Pecho", "Registrado por ana.lopez"),
        ("entry_logged", "😴 Siesta", "ana.lopez · duró 45 min"),
        ("reminder_done", "✅ Vitamina D", "Marcado como hecho por ana.lopez"),
    ]
    assert messages[2]["anchor"] == "2026-12-19T20:00:00.000Z"  # formato que lee el código nativo


async def test_many_entries_at_once_become_one_summary():
    entries = [AppliedChange(None, entry(f"e{i}")) for i in range(6)]
    messages = await BuildChangeNotifications(InMemorySyncStore()).execute(NOW, entries, "ana@x.com", NOW)
    assert len(messages) == 1
    assert messages[0]["type"] == "entries_logged"
    assert messages[0]["title"] == "ana registró 6 actividades"


class TestDueReminders:
    async def setup(self, anchor):
        users = InMemoryUserRepository()
        ana = await users.add("ana@example.com", "h")
        devices = InMemoryDeviceTokenRepository(users)
        await devices.upsert("tel-ana", ana.id, "android", NOW)
        store = InMemorySyncStore()
        await store.apply(ana.space_id, SyncBatch(reminders=(reminder(anchor=anchor),)))
        clock = FixedClock(NOW)
        messenger = FakeMessenger()
        return NotifyDueReminders(store, devices, messenger, clock), messenger, clock, store, ana

    async def test_due_reminder_is_notified_once_to_every_device(self):
        uc, messenger, _, _, _ = await self.setup(anchor=NOW - 61 * MIN)
        assert await uc.execute() == 1
        tokens, data = messenger.messages[0]
        assert tokens == ["tel-ana"]
        assert data["type"] == "reminder_due"
        assert data["title"] == "⏰ Vitamina D"
        assert await uc.execute() == 0  # ya reclamado

    async def test_not_due_yet(self):
        uc, messenger, _, _, _ = await self.setup(anchor=NOW - 30 * MIN)
        assert await uc.execute() == 0
        assert messenger.messages == []

    async def test_long_overdue_after_downtime_is_claimed_silently(self):
        uc, messenger, _, _, _ = await self.setup(anchor=NOW - timedelta(hours=5))
        assert await uc.execute() == 0
        assert messenger.messages == []

    async def test_after_done_the_next_cycle_is_notified_again(self):
        uc, messenger, clock, store, ana = await self.setup(anchor=NOW - 61 * MIN)
        await uc.execute()
        await store.apply(
            ana.space_id,
            SyncBatch(
                reminders=(
                    Reminder(
                        id="r1", name="Vitamina D", interval_minutes=60, anchor=NOW, updated_at=NOW + MIN
                    ),
                )
            ),
        )
        clock.current = NOW + 61 * MIN
        assert await uc.execute() == 1
        assert len(messenger.messages) == 2
