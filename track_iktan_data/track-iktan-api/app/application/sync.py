from collections.abc import Callable, Iterable
from dataclasses import replace
from datetime import timedelta
from typing import TypeVar
from uuid import UUID

from app.domain.sync import (
    Changes,
    PushResult,
    RecordKind,
    Rejected,
    SyncBatch,
    SyncRecord,
    validate_activity_type,
    validate_entry,
    validate_reminder,
)
from app.ports.clock import Clock
from app.ports.sync import SyncStore

# Un reloj de cliente adelantado ganaría todos los conflictos para siempre: se recorta a "ahora".
MAX_CLOCK_SKEW = timedelta(minutes=5)

R = TypeVar("R", bound=SyncRecord)


class PushChanges:
    def __init__(self, store: SyncStore, clock: Clock) -> None:
        self._store = store
        self._clock = clock

    async def execute(self, space_id: UUID, batch: SyncBatch) -> PushResult:
        now = self._clock.now()
        rejected: list[Rejected] = []

        def prepare(
            items: Iterable[R], kind: RecordKind, validate: Callable[[R], str | None]
        ) -> tuple[R, ...]:
            latest: dict[str, R] = {}
            for item in items:
                # Las lápidas solo necesitan id y updated_at; su contenido ya no importa.
                reason = None if item.deleted else validate(item)
                if reason:
                    rejected.append(Rejected(kind=kind, id=item.id, reason=reason))
                    continue
                if item.updated_at > now + MAX_CLOCK_SKEW:
                    item = replace(item, updated_at=now)
                # Si el mismo id viene repetido en el lote, cuenta solo la versión más reciente.
                current = latest.get(item.id)
                if current is None or item.updated_at > current.updated_at:
                    latest[item.id] = item
            return tuple(latest.values())

        clean = SyncBatch(
            activity_types=prepare(batch.activity_types, "activity_type", validate_activity_type),
            entries=prepare(batch.entries, "entry", validate_entry),
            reminders=prepare(batch.reminders, "reminder", validate_reminder),
        )
        result = await self._store.apply(space_id, clean)
        return PushResult(
            revision=result.revision,
            applied=result.applied,
            stale=len(clean) - result.applied,
            rejected=tuple(rejected),
            changes=result.changes,
        )


class PullChanges:
    def __init__(self, store: SyncStore) -> None:
        self._store = store

    async def execute(self, space_id: UUID, since: int) -> Changes:
        # Un dispositivo nuevo (since=0) no necesita lápidas: solo el estado vigente.
        return await self._store.changes_since(space_id, since, include_deleted=since > 0)
