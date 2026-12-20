from collections.abc import Sequence
from itertools import batched
from typing import Any
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.postgres.models import ActivityEntryRow, ActivityTypeRow, ReminderRow, SpaceRow
from app.domain.sync import ActivityEntry, ActivityType, ApplyResult, Changes, Reminder, SyncBatch

_CHUNK = 500  # filas por INSERT multi-valor
_KEY = ("space_id", "id")

_SyncTable = type[ActivityTypeRow] | type[ActivityEntryRow] | type[ReminderRow]


def _type_row(t: ActivityType) -> dict[str, Any]:
    return {
        "id": t.id,
        "name": t.name,
        "icon": t.icon,
        "mode": t.mode,
        "options": list(t.options),
        "updated_at": t.updated_at,
        "deleted": t.deleted,
    }


def _entry_row(e: ActivityEntry) -> dict[str, Any]:
    return {
        "id": e.id,
        "type_id": e.type_id,
        "option": e.option,
        "start_at": e.start,
        "end_at": e.end,
        "note": e.note,
        "updated_at": e.updated_at,
        "deleted": e.deleted,
    }


def _reminder_row(r: Reminder) -> dict[str, Any]:
    return {
        "id": r.id,
        "name": r.name,
        "interval_minutes": r.interval_minutes,
        "anchor": r.anchor,
        "updated_at": r.updated_at,
        "deleted": r.deleted,
    }


class SqlSyncStore:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def apply(self, space_id: UUID, batch: SyncBatch) -> ApplyResult:
        if len(batch) == 0:
            return ApplyResult(revision=await self._current_revision(space_id), applied=0)
        try:
            # Incrementar la revisión bloquea la fila del espacio: los push de todos sus miembros se
            # serializan y las revisiones quedan confirmadas en orden (el pull no se salta filas).
            revision = await self._session.scalar(
                update(SpaceRow)
                .where(SpaceRow.id == space_id)
                .values(sync_revision=SpaceRow.sync_revision + 1)
                .returning(SpaceRow.sync_revision)
            )
            if revision is None:
                raise LookupError(f"Espacio {space_id} no existe")

            applied = 0
            applied += await self._upsert(
                ActivityTypeRow, [_type_row(t) for t in batch.activity_types], space_id, revision
            )
            applied += await self._upsert(
                ActivityEntryRow, [_entry_row(e) for e in batch.entries], space_id, revision
            )
            applied += await self._upsert(
                ReminderRow, [_reminder_row(r) for r in batch.reminders], space_id, revision
            )

            if applied == 0:  # todo estaba obsoleto: no se consume una revisión
                await self._session.rollback()
                return ApplyResult(revision=revision - 1, applied=0)
            await self._session.commit()
            return ApplyResult(revision=revision, applied=applied)
        except BaseException:
            await self._session.rollback()
            raise

    async def _upsert(
        self, table: _SyncTable, rows: Sequence[dict[str, Any]], space_id: UUID, revision: int
    ) -> int:
        applied = 0
        for chunk in batched(rows, _CHUNK):
            values = [{**row, "space_id": space_id, "revision": revision} for row in chunk]
            stmt = insert(table).values(values)
            columns = [c for c in values[0] if c not in _KEY]
            stmt = stmt.on_conflict_do_update(
                index_elements=list(_KEY),
                set_={c: stmt.excluded[c] for c in columns},
                # Última escritura gana; en empate se queda lo que ya tiene el servidor.
                where=table.updated_at < stmt.excluded.updated_at,
            ).returning(table.id)
            applied += len((await self._session.execute(stmt)).all())
        return applied

    async def changes_since(self, space_id: UUID, since: int, include_deleted: bool) -> Changes:
        # La revisión se lee primero: si un push entra a la mitad, el siguiente pull lo vuelve a
        # traer (los upserts del cliente son idempotentes), en lugar de perderlo.
        revision = await self._current_revision(space_id)

        async def fetch(table: _SyncTable) -> Sequence[Any]:
            query = select(table).where(table.space_id == space_id, table.revision > since)
            if not include_deleted:
                query = query.where(table.deleted.is_(False))
            return (await self._session.scalars(query.order_by(table.revision, table.id))).all()

        types = await fetch(ActivityTypeRow)
        entries = await fetch(ActivityEntryRow)
        reminders = await fetch(ReminderRow)
        return Changes(
            revision=revision,
            activity_types=tuple(
                ActivityType(
                    id=r.id,
                    name=r.name,
                    icon=r.icon,
                    mode=r.mode,
                    options=tuple(r.options),
                    updated_at=r.updated_at,
                    deleted=r.deleted,
                )
                for r in types
            ),
            entries=tuple(
                ActivityEntry(
                    id=r.id,
                    type_id=r.type_id,
                    option=r.option,
                    start=r.start_at,
                    end=r.end_at,
                    note=r.note,
                    updated_at=r.updated_at,
                    deleted=r.deleted,
                )
                for r in entries
            ),
            reminders=tuple(
                Reminder(
                    id=r.id,
                    name=r.name,
                    interval_minutes=r.interval_minutes,
                    anchor=r.anchor,
                    updated_at=r.updated_at,
                    deleted=r.deleted,
                )
                for r in reminders
            ),
        )

    async def _current_revision(self, space_id: UUID) -> int:
        return await self._session.scalar(select(SpaceRow.sync_revision).where(SpaceRow.id == space_id)) or 0
