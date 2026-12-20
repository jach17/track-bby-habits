"""Contrato JSON de /sync. Las fechas deben llevar zona horaria (ISO-8601 con Z u offset)."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StringConstraints

from app.domain import sync as d

RecordId = Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]
Name = Annotated[str, StringConstraints(max_length=100)]
OptionText = Annotated[str, StringConstraints(max_length=200)]

MAX_TYPES = 500
MAX_ENTRIES = 5000
MAX_REMINDERS = 500


class ActivityTypeDto(BaseModel):
    id: RecordId
    name: Name
    icon: Annotated[str, StringConstraints(max_length=32)]
    mode: Literal["instant", "span"]
    options: list[OptionText] = Field(default_factory=list, max_length=50)
    updated_at: AwareDatetime
    deleted: bool = False

    def to_domain(self) -> d.ActivityType:
        return d.ActivityType(
            id=self.id,
            name=self.name,
            icon=self.icon,
            mode=self.mode,
            options=tuple(self.options),
            updated_at=self.updated_at,
            deleted=self.deleted,
        )

    @classmethod
    def of(cls, t: d.ActivityType) -> "ActivityTypeDto":
        return cls(
            id=t.id,
            name=t.name,
            icon=t.icon,
            mode=t.mode,
            options=list(t.options),
            updated_at=t.updated_at,
            deleted=t.deleted,
        )


class ActivityEntryDto(BaseModel):
    id: RecordId
    type_id: RecordId
    option: OptionText | None = None
    start: AwareDatetime
    end: AwareDatetime | None = None
    note: Annotated[str, StringConstraints(max_length=2000)] | None = None
    updated_at: AwareDatetime
    deleted: bool = False

    def to_domain(self) -> d.ActivityEntry:
        return d.ActivityEntry(
            id=self.id,
            type_id=self.type_id,
            option=self.option,
            start=self.start,
            end=self.end,
            note=self.note,
            updated_at=self.updated_at,
            deleted=self.deleted,
        )

    @classmethod
    def of(cls, e: d.ActivityEntry) -> "ActivityEntryDto":
        return cls(
            id=e.id,
            type_id=e.type_id,
            option=e.option,
            start=e.start,
            end=e.end,
            note=e.note,
            updated_at=e.updated_at,
            deleted=e.deleted,
        )


class ReminderDto(BaseModel):
    id: RecordId
    name: Name
    interval_minutes: int = Field(le=60 * 24 * 365)
    anchor: AwareDatetime
    updated_at: AwareDatetime
    deleted: bool = False

    def to_domain(self) -> d.Reminder:
        return d.Reminder(
            id=self.id,
            name=self.name,
            interval_minutes=self.interval_minutes,
            anchor=self.anchor,
            updated_at=self.updated_at,
            deleted=self.deleted,
        )

    @classmethod
    def of(cls, r: d.Reminder) -> "ReminderDto":
        return cls(
            id=r.id,
            name=r.name,
            interval_minutes=r.interval_minutes,
            anchor=r.anchor,
            updated_at=r.updated_at,
            deleted=r.deleted,
        )


class PushRequest(BaseModel):
    # Espacio al que pertenecen los datos según el dispositivo. Si la cuenta ya cambió de espacio
    # (se unió o salió desde otro teléfono), el push se rechaza con 409 para no mezclar datos.
    space_id: UUID | None = None
    activity_types: list[ActivityTypeDto] = Field(default_factory=list, max_length=MAX_TYPES)
    entries: list[ActivityEntryDto] = Field(default_factory=list, max_length=MAX_ENTRIES)
    reminders: list[ReminderDto] = Field(default_factory=list, max_length=MAX_REMINDERS)

    def to_domain(self) -> d.SyncBatch:
        return d.SyncBatch(
            activity_types=tuple(t.to_domain() for t in self.activity_types),
            entries=tuple(e.to_domain() for e in self.entries),
            reminders=tuple(r.to_domain() for r in self.reminders),
        )


class RejectedDto(BaseModel):
    kind: Literal["activity_type", "entry", "reminder"]
    id: str
    reason: str


class PushResponse(BaseModel):
    revision: int
    applied: int
    stale: int
    rejected: list[RejectedDto]

    @classmethod
    def of(cls, r: d.PushResult) -> "PushResponse":
        return cls(
            revision=r.revision,
            applied=r.applied,
            stale=r.stale,
            rejected=[RejectedDto(kind=x.kind, id=x.id, reason=x.reason) for x in r.rejected],
        )


class PullResponse(BaseModel):
    space_id: UUID
    revision: int
    activity_types: list[ActivityTypeDto]
    entries: list[ActivityEntryDto]
    reminders: list[ReminderDto]

    @classmethod
    def of(cls, space_id: UUID, c: d.Changes) -> "PullResponse":
        return cls(
            space_id=space_id,
            revision=c.revision,
            activity_types=[ActivityTypeDto.of(t) for t in c.activity_types],
            entries=[ActivityEntryDto.of(e) for e in c.entries],
            reminders=[ReminderDto.of(r) for r in c.reminders],
        )
