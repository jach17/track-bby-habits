from datetime import datetime
from typing import Protocol
from uuid import UUID

from app.domain.sync import ActivityType, ApplyResult, Changes, Reminder, SyncBatch


class SyncStore(Protocol):
    async def apply(self, space_id: UUID, batch: SyncBatch) -> ApplyResult:
        """Aplica el lote en una sola transacción con última-escritura-gana: un registro solo se
        sobrescribe si el entrante tiene `updated_at` estrictamente mayor. Si algo cambió, la
        revisión del usuario aumenta y los registros escritos quedan marcados con ella."""
        ...

    async def claim_due_reminders(self, now: datetime) -> list[tuple[UUID, Reminder]]:
        """Recordatorios cuyo ciclo actual (anchor + intervalo) ya venció y aún no se avisó; los marca
        como avisados en la misma operación, así cada vencimiento se reclama una sola vez."""
        ...

    async def types_by_id(self, space_id: UUID, ids: list[str]) -> dict[str, ActivityType]: ...

    async def changes_since(self, space_id: UUID, since: int, include_deleted: bool) -> Changes:
        """Registros con revisión > `since`, y la revisión actual del espacio."""
        ...
