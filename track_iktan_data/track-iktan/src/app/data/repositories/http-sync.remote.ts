import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

import { ApiConfig } from '../../core/http/api-config';
import { ConflictError } from '../../domain/errors/conflict-error';
import { SpaceChangedError } from '../../domain/errors/space-changed-error';
import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { ActivityType } from '../../domain/models/activity-type.model';
import { Reminder } from '../../domain/models/reminder.model';
import { PulledChanges, PushOutcome, SyncBatch, SyncKind, Versioned } from '../../domain/models/sync.model';
import { SyncRemote } from '../../domain/repositories/sync-remote.repository';

// ---- Contrato JSON de /sync (snake_case, fechas ISO-8601 con zona horaria) ----

interface Stamp {
  id: string;
  updated_at: string;
  deleted: boolean;
}

export interface ActivityTypeWire extends Stamp {
  name: string;
  icon: string;
  mode: 'instant' | 'span';
  options: string[];
}

export interface EntryWire extends Stamp {
  type_id: string;
  option: string | null;
  start: string;
  end: string | null;
  note: string | null;
}

export interface ReminderWire extends Stamp {
  name: string;
  interval_minutes: number;
  anchor: string;
}

interface PushResponse {
  revision: number;
  applied: number;
  stale: number;
  rejected: { kind: 'activity_type' | 'entry' | 'reminder'; id: string; reason: string }[];
}

interface PullResponse {
  space_id: string;
  revision: number;
  activity_types: ActivityTypeWire[];
  entries: EntryWire[];
  reminders: ReminderWire[];
}

const KIND_FROM_WIRE: Record<PushResponse['rejected'][number]['kind'], SyncKind> = {
  activity_type: 'type',
  entry: 'entry',
  reminder: 'reminder',
};

export class HttpSyncRemote extends SyncRemote {
  constructor(
    private readonly http: HttpClient,
    private readonly config: ApiConfig,
    /** Token FCM de este dispositivo: el servidor no le manda el aviso de sus propios cambios. */
    private readonly deviceToken: () => string | null = () => null,
  ) {
    super();
  }

  async push(batch: SyncBatch, spaceId: string | null): Promise<PushOutcome> {
    const body = {
      ...(spaceId ? { space_id: spaceId } : {}),
      activity_types: batch.types.map((v) => typeToWire(v)),
      entries: batch.entries.map((v) => entryToWire(v)),
      reminders: batch.reminders.map((v) => reminderToWire(v)),
    };
    const token = this.deviceToken();
    const headers: Record<string, string> = token ? { 'X-Device-Token': token } : {};
    let res: PushResponse;
    try {
      res = await firstValueFrom(this.http.post<PushResponse>(`${this.config.baseUrl}/sync/push`, body, { headers }));
    } catch (err) {
      // 409 en /sync/push = la cuenta ya está en otro espacio.
      throw err instanceof ConflictError ? new SpaceChangedError() : err;
    }
    return {
      applied: res.applied,
      stale: res.stale,
      rejected: res.rejected.map((r) => ({ kind: KIND_FROM_WIRE[r.kind], id: r.id, reason: r.reason })),
    };
  }

  async pull(since: number): Promise<PulledChanges> {
    const res = await firstValueFrom(
      this.http.get<PullResponse>(`${this.config.baseUrl}/sync/pull`, { params: { since } }),
    );
    return {
      spaceId: res.space_id,
      revision: res.revision,
      types: res.activity_types.map(typeFromWire),
      entries: res.entries.map(entryFromWire),
      reminders: res.reminders.map(reminderFromWire),
    };
  }
}

// ---- mapeo ----

const stamp = (v: Versioned<unknown>): Stamp => ({ id: v.id, updated_at: v.updatedAt.toISOString(), deleted: v.data === null });

export function typeToWire(v: Versioned<ActivityType>): ActivityTypeWire {
  const t = v.data;
  return { ...stamp(v), name: t?.name ?? '', icon: t?.icon ?? '', mode: t?.mode ?? 'instant', options: [...(t?.options ?? [])] };
}

/** El servidor valida el formato de type_id también en lápidas, aunque ignora su contenido. */
const TOMBSTONE_TYPE_ID = 'deleted';

export function entryToWire(v: Versioned<ActivityEntry>): EntryWire {
  const e = v.data;
  return {
    ...stamp(v),
    type_id: e?.typeId ?? TOMBSTONE_TYPE_ID,
    option: e?.option ?? null,
    start: (e?.start ?? v.updatedAt).toISOString(),
    end: e?.end ? e.end.toISOString() : null,
    note: e?.note?.trim() || null,
  };
}

export function reminderToWire(v: Versioned<Reminder>): ReminderWire {
  const r = v.data;
  // En lápidas el contenido se ignora, pero la tabla exige interval_minutes > 0.
  return { ...stamp(v), name: r?.name ?? '', interval_minutes: r?.intervalMinutes ?? 1, anchor: (r?.anchor ?? v.updatedAt).toISOString() };
}

const version = <T>(w: Stamp, data: T): Versioned<T> => ({
  id: w.id,
  data: w.deleted ? null : data,
  updatedAt: new Date(w.updated_at),
});

export function typeFromWire(w: ActivityTypeWire): Versioned<ActivityType> {
  return version(w, { id: w.id, name: w.name, icon: w.icon, mode: w.mode, options: w.options ?? [] });
}

export function entryFromWire(w: EntryWire): Versioned<ActivityEntry> {
  return version(w, {
    id: w.id,
    typeId: w.type_id,
    option: w.option ?? null,
    start: new Date(w.start),
    end: w.end ? new Date(w.end) : null,
    ...(w.note ? { note: w.note } : {}),
  });
}

export function reminderFromWire(w: ReminderWire): Versioned<Reminder> {
  return version(w, { id: w.id, name: w.name, intervalMinutes: w.interval_minutes, anchor: new Date(w.anchor) });
}
