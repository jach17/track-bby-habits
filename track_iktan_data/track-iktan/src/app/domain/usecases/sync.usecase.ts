import { DomainError } from '../errors/domain-error';
import { SpaceChangedError } from '../errors/space-changed-error';
import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityType } from '../models/activity-type.model';
import { Reminder } from '../models/reminder.model';
import { PulledChanges, PushOutcome, SyncBatch, SyncKind, SyncReport, Versioned } from '../models/sync.model';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { ReminderRepository } from '../repositories/reminder.repository';
import { SyncRemote } from '../repositories/sync-remote.repository';
import { SyncStateRepository } from '../repositories/sync-state.repository';
import { fingerprint, SyncRecord, syncKey } from '../rules/sync-fingerprint';
import { Clock } from '../services/clock';

/** Tamaño de cada lote de subida (el servidor acepta 500 / 5000 / 500; se usa menos para peticiones ligeras). */
const CHUNK = { types: 500, entries: 1000, reminders: 500 } as const;

interface LocalData {
  types: ActivityType[];
  entries: ActivityEntry[];
  reminders: Reminder[];
}

type Fingerprints = Record<string, string>;

/**
 * Sincroniza los datos locales con el servidor (local-first, gana la última escritura).
 *
 * Detecta cambios comparando cada registro con la huella que tenía en la última sincronización, así que
 * también sube lo que escribieron el widget o las notificaciones (código nativo) sin pasar por la app.
 * Lo nuevo o modificado se sube con la hora actual; lo que ya no existe se sube como lápida.
 *
 * Los datos pertenecen a un espacio (personal o compartido). Si la cuenta cambia de espacio, el servidor
 * lo indica (409 al subir o un space_id distinto al bajar) y los datos locales se reemplazan por los del
 * espacio nuevo; los del anterior se conservan en el servidor.
 *
 * Orden: (1) solo la primera vez con una cuenta, bajar el estado del servidor, que gana sobre los registros
 * locales con el mismo id (p. ej. categorías por defecto); (2) subir cambios locales; (3) bajar cambios de
 * otros dispositivos desde la última revisión. Un registro que se modifica localmente mientras se sincroniza
 * no se pisa: se sube en la siguiente sincronización.
 */
export class SyncUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly reminders: ReminderRepository,
    private readonly remote: SyncRemote,
    private readonly state: SyncStateRepository,
    private readonly clock: Clock,
  ) {}

  async execute(userId: string): Promise<SyncReport & { rejectedDetail: PushOutcome['rejected'] }> {
    try {
      return await this.once(userId);
    } catch (err) {
      if (!(err instanceof SpaceChangedError)) throw err;
      // La cuenta se unió a otro espacio o salió de él (desde este u otro dispositivo): los datos locales
      // son del espacio anterior, que ya está en el servidor. Se reemplazan por los del espacio actual.
      await this.resetLocal(userId);
      return { ...(await this.once(userId)), localChanged: true, spaceChanged: true };
    }
  }

  private async once(userId: string): Promise<SyncReport & { rejectedDetail: PushOutcome['rejected'] }> {
    const saved = await this.state.get();
    // Nunca se mezclan cuentas: PrepareAccountDataUseCase vacía el dispositivo antes de cambiar de dueño.
    if (saved?.userId && saved.userId !== userId) {
      throw new DomainError('Los datos de este dispositivo pertenecen a otra cuenta.');
    }
    const fps: Fingerprints = { ...(saved?.fingerprints ?? {}) };
    let revision = saved?.revision ?? 0;
    let spaceId = saved?.spaceId ?? null;
    let pulled = 0;
    let localChanged = false;
    const save = (rev: number) => this.state.save({ userId, spaceId, revision: rev, fingerprints: fps });

    if (revision === 0) {
      const initial = await this.remote.pull(0);
      spaceId = this.checkSpace(spaceId, initial.spaceId);
      const r = await this.applyRemote(initial, fps, true);
      pulled += r.applied;
      localChanged ||= r.applied > 0;
      revision = initial.revision;
      await save(revision);
    }

    let pushed = 0;
    const rejected: PushOutcome['rejected'][number][] = [];
    for (const chunk of chunks(this.diff(await this.readLocal(), fps, this.clock.now()))) {
      const out = await this.remote.push(chunk, spaceId);
      pushed += out.applied;
      rejected.push(...out.rejected);
      // También los rechazados se dan por sincronizados: reintentarlos fallaría igual en cada sincronización.
      markSynced('type', chunk.types, fps);
      markSynced('entry', chunk.entries, fps);
      markSynced('reminder', chunk.reminders, fps);
      // La revisión no avanza aquí: el pull siguiente debe traer lo que otros subieron antes que nosotros.
      await save(revision);
    }

    const changes = await this.remote.pull(revision);
    spaceId = this.checkSpace(spaceId, changes.spaceId);
    const r = await this.applyRemote(changes, fps, false);
    pulled += r.applied;
    localChanged ||= r.applied > 0;
    await save(changes.revision);

    return { pushed, pulled, rejected: rejected.length, rejectedDetail: rejected, localChanged, spaceChanged: false };
  }

  /** Adopta el espacio si aún no se conocía (instalaciones anteriores a los espacios); si cambió, lo avisa. */
  private checkSpace(known: string | null, server: string): string {
    if (known !== null && known !== server) throw new SpaceChangedError();
    return server;
  }

  private async resetLocal(userId: string): Promise<void> {
    await this.entries.replaceAll([]);
    await this.reminders.replaceAll([]);
    await this.types.replaceAll([]); // al recargar se siembran las categorías por defecto si el espacio no trae
    await this.state.save({ userId, spaceId: null, revision: 0, fingerprints: {} });
  }

  /** Cuántos cambios locales aún no llegan al servidor (para avisar antes de cerrar sesión). */
  async pendingChanges(): Promise<number> {
    const saved = await this.state.get();
    const b = this.diff(await this.readLocal(), { ...(saved?.fingerprints ?? {}) }, this.clock.now());
    return b.types.length + b.entries.length + b.reminders.length;
  }

  private async readLocal(): Promise<LocalData> {
    const [types, entries, reminders] = await Promise.all([
      this.types.getAll(),
      this.entries.getAll(),
      this.reminders.getAll(),
    ]);
    return { types, entries, reminders };
  }

  /** Registros que difieren de lo último sincronizado, más lápidas de los que ya no existen. */
  private diff(local: LocalData, fps: Fingerprints, now: Date): SyncBatch {
    const seen = new Set<string>();
    const changed = <T extends SyncRecord>(kind: SyncKind, list: T[]): Versioned<T>[] =>
      list.flatMap((rec) => {
        const key = syncKey(kind, rec.id);
        seen.add(key);
        return fps[key] === fingerprint(kind, rec) ? [] : [{ id: rec.id, data: rec, updatedAt: now }];
      });

    const batch = {
      types: changed('type', local.types),
      entries: changed('entry', local.entries),
      reminders: changed('reminder', local.reminders),
    };
    const target: Record<SyncKind, Versioned<SyncRecord>[]> = {
      type: batch.types,
      entry: batch.entries,
      reminder: batch.reminders,
    };
    for (const key of Object.keys(fps)) {
      if (seen.has(key)) continue;
      const at = key.indexOf(':');
      const kind = key.slice(0, at) as SyncKind;
      target[kind]?.push({ id: key.slice(at + 1), data: null, updatedAt: now });
    }
    return batch;
  }

  /**
   * Aplica cambios del servidor sobre lo que hay guardado en este momento. Con `serverWins = false`
   * se omiten los registros con cambios locales aún no subidos. Devuelve cuántos registros cambiaron.
   */
  private async applyRemote(changes: PulledChanges, fps: Fingerprints, serverWins: boolean): Promise<{ applied: number }> {
    const local = await this.readLocal();
    let applied = 0;

    const merge = <T extends SyncRecord>(kind: SyncKind, list: T[], incoming: readonly Versioned<T>[]): T[] | null => {
      const byId = new Map(list.map((x) => [x.id, x]));
      let dirty = false;
      for (const v of incoming) {
        const key = syncKey(kind, v.id);
        const current = byId.get(v.id);
        const currentFp = current ? fingerprint(kind, current) : undefined;
        if (!serverWins && currentFp !== fps[key]) continue;

        if (v.data === null) {
          if (current) {
            byId.delete(v.id);
            dirty = true;
            applied++;
          }
          delete fps[key];
        } else {
          const next = fingerprint(kind, v.data);
          if (currentFp !== next) {
            byId.set(v.id, v.data);
            dirty = true;
            applied++;
          }
          fps[key] = next;
        }
      }
      return dirty ? [...byId.values()] : null;
    };

    const types = merge('type', local.types, changes.types);
    const entries = merge('entry', local.entries, changes.entries);
    const reminders = merge('reminder', local.reminders, changes.reminders);
    if (types) await this.types.replaceAll(types);
    if (entries) await this.entries.replaceAll(entries);
    if (reminders) await this.reminders.replaceAll(reminders);
    return { applied };
  }
}

function markSynced<T extends SyncRecord>(kind: SyncKind, list: readonly Versioned<T>[], fps: Fingerprints): void {
  for (const v of list) {
    const key = syncKey(kind, v.id);
    if (v.data === null) delete fps[key];
    else fps[key] = fingerprint(kind, v.data);
  }
}

function* chunks(batch: SyncBatch): Generator<SyncBatch> {
  const n = Math.max(
    Math.ceil(batch.types.length / CHUNK.types),
    Math.ceil(batch.entries.length / CHUNK.entries),
    Math.ceil(batch.reminders.length / CHUNK.reminders),
  );
  for (let i = 0; i < n; i++) {
    yield {
      types: batch.types.slice(i * CHUNK.types, (i + 1) * CHUNK.types),
      entries: batch.entries.slice(i * CHUNK.entries, (i + 1) * CHUNK.entries),
      reminders: batch.reminders.slice(i * CHUNK.reminders, (i + 1) * CHUNK.reminders),
    };
  }
}
