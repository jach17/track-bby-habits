"""Qué cambios merecen una notificación visible para los demás miembros del espacio, y su texto.

El servidor solo ve versiones de registros (local-first), así que los eventos se infieren comparando la
versión anterior con la nueva. Solo cuentan cambios "de ahora" (RECENT): la primera sincronización de un
dispositivo o una importación de historial suben registros viejos y no deben notificar nada.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.domain.sync import ActivityEntry, ActivityType, AppliedChange, Reminder

RECENT = timedelta(minutes=15)
# Un vencimiento que el servidor detecta tarde (p. ej. tras estar caído) ya no se avisa.
DUE_GRACE = timedelta(minutes=10)
# Con más registros en un mismo push se manda un resumen en lugar de una notificación por cada uno.
MAX_SINGLE_ENTRY_NOTIFICATIONS = 3


@dataclass(frozen=True, slots=True)
class EntryLogged:
    entry: ActivityEntry


@dataclass(frozen=True, slots=True)
class ReminderDone:
    reminder: Reminder


SyncEvent = EntryLogged | ReminderDone


def _alive(rec: ActivityEntry | Reminder | None) -> bool:
    return rec is not None and not rec.deleted


def detect_events(changes: Iterable[AppliedChange], now: datetime) -> list[SyncEvent]:
    events: list[SyncEvent] = []
    for c in changes:
        after, before = c.after, c.before
        if not _alive(after):
            continue
        if isinstance(after, ActivityEntry):
            # Suma al conteo cuando queda completo: registro instantáneo nuevo o actividad recién terminada.
            was_complete = isinstance(before, ActivityEntry) and _alive(before) and before.end is not None
            if after.end is not None and not was_complete and now - after.end <= RECENT:
                events.append(EntryLogged(after))
        elif isinstance(after, Reminder) and isinstance(before, Reminder) and _alive(before):
            # "Hecho" reinicia la cuenta: el ancla avanza a la hora actual.
            if after.anchor > before.anchor and now - after.anchor <= RECENT:
                events.append(ReminderDone(after))
    return events


# ---- mensajes (data-only: la app los muestra con su propio código nativo) ----


def js_iso(d: datetime) -> str:
    """Mismo formato que Date.toISOString() de JavaScript, que es el que lee el código nativo."""
    return d.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def actor_name(email: str) -> str:
    """Nombre corto para el texto: la parte local del correo."""
    return email.partition("@")[0]


def _duration(start: datetime, end: datetime) -> str:
    minutes = max(0, round((end - start).total_seconds() / 60))
    hours, rest = divmod(minutes, 60)
    return f"{hours} h {rest:02d} min" if hours else f"{rest} min"


def entry_messages(
    events: list[EntryLogged], types: dict[str, ActivityType], actor: str
) -> list[dict[str, str]]:
    def label(e: ActivityEntry) -> str:
        t = types.get(e.type_id)
        name = f"{t.icon} {t.name}" if t else "Actividad"
        return f"{name} · {e.option}" if e.option else name

    if len(events) > MAX_SINGLE_ENTRY_NOTIFICATIONS:
        return [
            {
                "type": "entries_logged",
                "title": f"{actor} registró {len(events)} actividades",
                "body": ", ".join(label(ev.entry) for ev in events[:5]) + ("…" if len(events) > 5 else ""),
            }
        ]
    messages = []
    for ev in events:
        e = ev.entry
        t = types.get(e.type_id)
        span = t is not None and t.mode == "span" and e.end is not None and e.end > e.start
        body = f"{actor} · duró {_duration(e.start, e.end)}" if span else f"Registrado por {actor}"
        messages.append({"type": "entry_logged", "entry_id": e.id, "title": label(e), "body": body})
    return messages


def reminder_done_message(event: ReminderDone, actor: str) -> dict[str, str]:
    r = event.reminder
    return {
        "type": "reminder_done",
        "reminder_id": r.id,
        "anchor": js_iso(r.anchor),
        "interval_minutes": str(r.interval_minutes),
        "title": f"✅ {r.name}",
        "body": f"Marcado como hecho por {actor}",
    }


def reminder_due_message(r: Reminder) -> dict[str, str]:
    return {
        "type": "reminder_due",
        "reminder_id": r.id,
        "anchor": js_iso(r.anchor),
        "interval_minutes": str(r.interval_minutes),
        "name": r.name,
        "title": f"⏰ {r.name}",
        "body": "Ya es hora",
    }
