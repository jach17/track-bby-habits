import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityType } from '../models/activity-type.model';
import { Reminder } from '../models/reminder.model';
import { SyncKind } from '../models/sync.model';

export type SyncRecord = ActivityType | ActivityEntry | Reminder;

/**
 * Huella del contenido sincronizable de un registro. Dos registros con la misma huella son iguales
 * para el servidor; así se detectan cambios sin importar quién los hizo (la app, el widget o una notificación).
 */
export function fingerprint(kind: SyncKind, rec: SyncRecord): string {
  return hash(JSON.stringify(canonical(kind, rec)));
}

export const syncKey = (kind: SyncKind, id: string): string => `${kind}:${id}`;

function canonical(kind: SyncKind, rec: SyncRecord): unknown[] {
  switch (kind) {
    case 'type': {
      const t = rec as ActivityType;
      return [t.name, t.icon, t.mode, [...t.options]];
    }
    case 'entry': {
      const e = rec as ActivityEntry;
      return [e.typeId, e.option ?? null, e.start.getTime(), e.end?.getTime() ?? null, e.note?.trim() || null];
    }
    case 'reminder': {
      const r = rec as Reminder;
      return [r.name, r.intervalMinutes, r.anchor.getTime()];
    }
  }
}

/** cyrb53: hash no criptográfico de 53 bits; suficiente para detectar cambios y corto para guardarlo. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
