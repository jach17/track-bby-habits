"""Datos sincronizados desde la app (local-first). Los ids los genera el cliente.

Conflictos: gana la última escritura según `updated_at` (hora del cliente).
Las eliminaciones viajan como lápidas (`deleted=True`) para que se propaguen entre dispositivos.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

ActivityMode = Literal["instant", "span"]
RecordKind = Literal["activity_type", "entry", "reminder"]


@dataclass(frozen=True, slots=True)
class ActivityType:
    id: str
    name: str
    icon: str
    mode: ActivityMode
    options: tuple[str, ...]
    updated_at: datetime
    deleted: bool = False


@dataclass(frozen=True, slots=True)
class ActivityEntry:
    id: str
    type_id: str
    option: str | None
    start: datetime
    end: datetime | None
    note: str | None
    updated_at: datetime
    deleted: bool = False


@dataclass(frozen=True, slots=True)
class Reminder:
    id: str
    name: str
    interval_minutes: int
    anchor: datetime
    updated_at: datetime
    deleted: bool = False


SyncRecord = ActivityType | ActivityEntry | Reminder


@dataclass(frozen=True, slots=True)
class SyncBatch:
    activity_types: tuple[ActivityType, ...] = ()
    entries: tuple[ActivityEntry, ...] = ()
    reminders: tuple[Reminder, ...] = ()

    def __len__(self) -> int:
        return len(self.activity_types) + len(self.entries) + len(self.reminders)


@dataclass(frozen=True, slots=True)
class Rejected:
    kind: RecordKind
    id: str
    reason: str


@dataclass(frozen=True, slots=True)
class AppliedChange:
    """Registro (registro de actividad o recordatorio) que el servidor aceptó en un push: su versión
    previa (None si es nuevo) y la nueva. Sirve para detectar eventos que se notifican."""

    before: "ActivityEntry | Reminder | None"
    after: "ActivityEntry | Reminder"


@dataclass(frozen=True, slots=True)
class ApplyResult:
    """Lo que reporta el almacenamiento: `revision` es la revisión del espacio tras aplicar."""

    revision: int
    applied: int
    changes: tuple[AppliedChange, ...] = ()


@dataclass(frozen=True, slots=True)
class PushResult:
    revision: int
    applied: int
    stale: int  # ignorados porque el servidor ya tenía una versión igual o más reciente
    rejected: tuple[Rejected, ...]
    changes: tuple[AppliedChange, ...] = ()


@dataclass(frozen=True, slots=True)
class Changes:
    revision: int
    activity_types: tuple[ActivityType, ...]
    entries: tuple[ActivityEntry, ...]
    reminders: tuple[Reminder, ...]


# ---- reglas de validación (None = válido) ----


def validate_activity_type(t: ActivityType) -> str | None:
    if not t.name.strip():
        return "El nombre es obligatorio."
    if not t.icon.strip():
        return "El icono es obligatorio."
    seen: set[str] = set()
    for option in t.options:
        key = option.strip().lower()
        if not key:
            return "Las opciones no pueden estar vacías."
        if key in seen:
            return f'La opción "{option}" está repetida.'
        seen.add(key)
    return None


def validate_entry(e: ActivityEntry) -> str | None:
    if e.end is not None and e.end < e.start:
        return "El fin no puede ser anterior al inicio."
    return None


def validate_reminder(r: Reminder) -> str | None:
    if not r.name.strip():
        return "El nombre es obligatorio."
    if r.interval_minutes < 1:
        return "El intervalo debe ser de al menos 1 minuto."
    return None
