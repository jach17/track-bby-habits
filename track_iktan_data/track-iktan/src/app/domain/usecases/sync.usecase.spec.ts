import { DomainError } from '../errors/domain-error';
import { SpaceChangedError } from '../errors/space-changed-error';
import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityType } from '../models/activity-type.model';
import { Reminder } from '../models/reminder.model';
import { PulledChanges, PushOutcome, SyncBatch, SyncKind, SyncState, Versioned } from '../models/sync.model';
import { ReminderRepository } from '../repositories/reminder.repository';
import { SyncRemote } from '../repositories/sync-remote.repository';
import { SyncStateRepository } from '../repositories/sync-state.repository';
import { FixedClock, InMemoryEntryRepository, InMemoryTypeRepository, NAP } from '../../testing/fakes';
import { SyncUseCase } from './sync.usecase';
import { PrepareAccountDataUseCase } from './prepare-account-data.usecase';

class InMemoryReminders extends ReminderRepository {
  constructor(public items: Reminder[] = []) { super(); }
  async getAll() { return [...this.items]; }
  async add(r: Reminder) { this.items.push(r); }
  async update(r: Reminder) { this.items = this.items.map((x) => (x.id === r.id ? r : x)); }
  async remove(id: string) { this.items = this.items.filter((x) => x.id !== id); }
  async replaceAll(r: Reminder[]) { this.items = [...r]; }
}

class InMemorySyncState extends SyncStateRepository {
  value: SyncState | null = null;
  async get() { return this.value; }
  async save(s: SyncState) { this.value = { ...s, fingerprints: { ...s.fingerprints } }; }
}

type AnyVersion = Versioned<ActivityType | ActivityEntry | Reminder>;

interface SpaceData {
  revision: number;
  rows: Map<string, { kind: SyncKind; v: AnyVersion; rev: number }>;
}

/**
 * Mismas reglas que el backend: gana el updated_at más reciente, revisión por espacio, since=0 sin lápidas
 * y 409 (SpaceChangedError) si el dispositivo sube a un espacio que ya no es el activo de la cuenta.
 */
class FakeServer extends SyncRemote {
  /** Espacio activo de la cuenta (cambiarlo simula unirse a otro espacio o salir de él). */
  active = 'space-1';
  spaces = new Map<string, SpaceData>();
  pushes: SyncBatch[] = [];
  /** Permite simular algo que ocurre en el dispositivo mientras la petición está en vuelo. */
  beforePullResponse?: () => Promise<void>;

  private get space(): SpaceData {
    if (!this.spaces.has(this.active)) this.spaces.set(this.active, { revision: 0, rows: new Map() });
    return this.spaces.get(this.active)!;
  }

  get revision() {
    return this.space.revision;
  }

  get rows() {
    return this.space.rows;
  }

  async push(batch: SyncBatch, spaceId: string | null): Promise<PushOutcome> {
    if (spaceId !== null && spaceId !== this.active) throw new SpaceChangedError();
    this.pushes.push(batch);
    const space = this.space;
    let applied = 0;
    const take = (kind: SyncKind, list: readonly AnyVersion[]) => {
      for (const v of list) {
        const cur = space.rows.get(`${kind}:${v.id}`);
        if (cur && v.updatedAt.getTime() <= cur.v.updatedAt.getTime()) continue;
        space.rows.set(`${kind}:${v.id}`, { kind, v, rev: ++space.revision });
        applied++;
      }
    };
    take('type', batch.types);
    take('entry', batch.entries);
    take('reminder', batch.reminders);
    const total = batch.types.length + batch.entries.length + batch.reminders.length;
    return { applied, stale: total - applied, rejected: [] };
  }

  async pull(since: number): Promise<PulledChanges> {
    await this.beforePullResponse?.();
    const space = this.space;
    const rows = [...space.rows.values()].filter((r) => r.rev > since && (since > 0 || r.v.data !== null));
    const of = <T>(kind: SyncKind) => rows.filter((r) => r.kind === kind).map((r) => r.v as Versioned<T>);
    return {
      spaceId: this.active,
      revision: space.revision,
      types: of('type'),
      entries: of('entry'),
      reminders: of('reminder'),
    };
  }

  live(kind: SyncKind): AnyVersion[] {
    return [...this.rows.values()].filter((r) => r.kind === kind && r.v.data !== null).map((r) => r.v);
  }
}

const BREAST: ActivityType = { id: 'default-breast', name: 'Pecho', icon: '🤱', mode: 'instant', options: [] };
const entry = (id: string, start: string, typeId = 'default-breast'): ActivityEntry => ({
  id, typeId, option: null, start: new Date(start), end: new Date(start),
});

function device(server: FakeServer, clock: FixedClock, types: ActivityType[] = [BREAST, NAP]) {
  const t = new InMemoryTypeRepository(types);
  const e = new InMemoryEntryRepository();
  const r = new InMemoryReminders();
  const state = new InMemorySyncState();
  const uc = new SyncUseCase(t, e, r, server, state, clock);
  return { types: t, entries: e, reminders: r, state, sync: () => uc.execute('user-1'), uc };
}

function setup() {
  const server = new FakeServer();
  const clock = new FixedClock(new Date('2026-12-19T10:00:00Z'));
  /** Avanza el reloj para que cada cambio sea "más reciente" que el anterior. */
  const tick = () => (clock.current = new Date(clock.current.getTime() + 60_000));
  return { server, clock, tick };
}

describe('SyncUseCase', () => {
  it('sube todo en la primera sincronización y un dispositivo nuevo lo recibe', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z'), entry('e2', '2026-12-18T09:00:00Z')];
    a.reminders.items = [{ id: 'r1', name: 'Vitamina', intervalMinutes: 1440, anchor: new Date('2026-12-18T09:00:00Z') }];

    const ra = await a.sync();
    expect(ra.pushed).toBe(5); // 2 categorías + 2 registros + 1 recordatorio
    expect(ra.localChanged).toBe(false);

    const b = device(server, clock);
    const rb = await b.sync();
    expect(rb.localChanged).toBe(true);
    expect(b.entries.items.map((e) => e.id).sort()).toEqual(['e1', 'e2']);
    expect(b.reminders.items[0]).toEqual(a.reminders.items[0]);
    expect(b.types.items).toEqual(a.types.items);
  });

  it('no vuelve a subir nada si no hubo cambios', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z')];
    await a.sync();
    const pushes = server.pushes.length;

    const again = await a.sync();
    expect(server.pushes.length).toBe(pushes);
    expect(again).toMatchObject({ pushed: 0, pulled: 0, localChanged: false });
  });

  it('en la primera sincronización de un dispositivo, el servidor gana sobre categorías con el mismo id', async () => {
    const { server, clock, tick } = setup();
    const a = device(server, clock);
    a.types.items = [{ ...BREAST, name: 'Lactancia', icon: '🍼' }, NAP];
    await a.sync();

    tick();
    const b = device(server, clock); // recién instalado: categorías por defecto sin tocar
    b.entries.items = [entry('solo-en-b', '2026-12-19T07:00:00Z')];
    await b.sync();

    expect(b.types.items.find((t) => t.id === 'default-breast')!.name).toBe('Lactancia');
    expect(server.live('type').find((v) => v.id === 'default-breast')!.data).toMatchObject({ name: 'Lactancia' });
    // Lo que solo existía en B sí se sube.
    expect(server.live('entry').map((v) => v.id)).toEqual(['solo-en-b']);
  });

  it('propaga ediciones y eliminaciones entre dispositivos', async () => {
    const { server, clock, tick } = setup();
    const a = device(server, clock);
    const b = device(server, clock);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z'), entry('e2', '2026-12-18T09:00:00Z')];
    await a.sync();
    await b.sync();

    tick();
    b.entries.items = b.entries.items
      .filter((e) => e.id !== 'e1')
      .map((e) => (e.id === 'e2' ? { ...e, note: 'editado en B' } : e));
    await b.sync();
    await a.sync();

    expect(a.entries.items).toEqual([{ ...entry('e2', '2026-12-18T09:00:00Z'), note: 'editado en B' }]);
  });

  it('detecta cambios hechos fuera de la app (widget: registro nuevo y actividad finalizada)', async () => {
    const { server, clock, tick } = setup();
    const a = device(server, clock);
    a.entries.items = [{ id: 'siesta', typeId: 'nap', option: null, start: new Date('2026-12-19T09:00:00Z'), end: null }];
    await a.sync();

    tick();
    // El código nativo escribe directo en el almacenamiento.
    a.entries.items = [
      { ...a.entries.items[0], end: new Date('2026-12-19T09:45:00Z') },
      entry('desde-widget', '2026-12-19T09:50:00Z'),
    ];
    const r = await a.sync();
    expect(r.pushed).toBe(2);
    expect(server.live('entry').find((v) => v.id === 'siesta')!.data).toMatchObject({ end: new Date('2026-12-19T09:45:00Z') });
  });

  it('no pisa un cambio local hecho mientras se sincronizaba; lo sube la vez siguiente', async () => {
    const { server, clock, tick } = setup();
    const a = device(server, clock);
    const b = device(server, clock);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z')];
    await a.sync();
    await b.sync();

    tick();
    a.entries.items = [{ ...a.entries.items[0], note: 'de A' }];
    await a.sync();

    // B edita el mismo registro justo mientras su pull está en vuelo.
    tick();
    server.beforePullResponse = async () => {
      b.entries.items = [{ ...b.entries.items[0], note: 'de B' }];
      server.beforePullResponse = undefined;
    };
    await b.sync();
    expect(b.entries.items[0].note).toBe('de B');

    await b.sync();
    await a.sync();
    expect(a.entries.items[0].note).toBe('de B');
  });

  it('nunca mezcla cuentas: con datos de otra cuenta se niega a sincronizar', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    await a.sync();
    expect(a.state.value).toMatchObject({ userId: 'user-1' });

    const push = vi.spyOn(server, 'push');
    await expect(a.uc.execute('user-2')).rejects.toBeInstanceOf(DomainError);
    expect(push).not.toHaveBeenCalled();
  });

  it('cuenta los cambios pendientes de subir', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    expect(await a.uc.pendingChanges()).toBe(2); // categorías por defecto aún sin subir
    await a.sync();
    expect(await a.uc.pendingChanges()).toBe(0);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z')];
    expect(await a.uc.pendingChanges()).toBe(1);
  });

  it('divide subidas grandes en varios lotes', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    a.entries.items = Array.from({ length: 2500 }, (_, i) => entry(`e${i}`, '2026-12-18T08:00:00Z'));
    const r = await a.sync();
    expect(server.pushes.map((p) => p.entries.length)).toEqual([1000, 1000, 500]);
    expect(r.pushed).toBe(2502);
  });
});

describe('SyncUseCase con espacios compartidos', () => {
  async function sharedSpaceWith(server: FakeServer, clock: FixedClock, ids: string[]) {
    // Otra cuenta ya tiene datos en el espacio compartido "space-2".
    server.active = 'space-2';
    const owner = device(server, clock);
    owner.entries.items = ids.map((id) => entry(id, '2026-12-18T07:00:00Z'));
    await owner.sync();
    server.active = 'space-1';
  }

  it('al unirse a otro espacio con cambios pendientes, el 409 hace que se reemplacen los datos locales', async () => {
    const { server, clock, tick } = setup();
    await sharedSpaceWith(server, clock, ['compartido']);
    const a = device(server, clock);
    a.entries.items = [entry('personal', '2026-12-18T08:00:00Z')];
    await a.sync();

    tick();
    a.entries.items = [...a.entries.items, entry('pendiente', '2026-12-18T09:00:00Z')];
    server.active = 'space-2'; // la cuenta se unió desde este u otro teléfono
    const r = await a.sync();

    expect(r).toMatchObject({ spaceChanged: true, localChanged: true });
    expect(a.entries.items.map((e) => e.id)).toEqual(['compartido']);
    expect(a.state.value).toMatchObject({ spaceId: 'space-2' });
    // Nada del espacio personal se coló en el compartido.
    expect(server.live('entry').map((v) => v.id)).toEqual(['compartido']);
  });

  it('sin cambios pendientes lo detecta al bajar (space_id distinto) y al salir vuelve a los datos personales', async () => {
    const { server, clock } = setup();
    await sharedSpaceWith(server, clock, ['compartido']);
    const a = device(server, clock);
    a.entries.items = [entry('personal', '2026-12-18T08:00:00Z')];
    await a.sync();

    server.active = 'space-2';
    expect((await a.sync()).spaceChanged).toBe(true);
    expect(a.entries.items.map((e) => e.id)).toEqual(['compartido']);

    server.active = 'space-1'; // salió del espacio compartido
    await a.sync();
    expect(a.entries.items.map((e) => e.id)).toEqual(['personal']);
  });

  it('una instalación anterior a los espacios adopta el espacio sin borrar nada', async () => {
    const { server, clock } = setup();
    const a = device(server, clock);
    a.entries.items = [entry('e1', '2026-12-18T08:00:00Z')];
    await a.sync();
    const { spaceId: _drop, ...legacy } = a.state.value!;
    a.state.value = legacy;

    const r = await a.sync();
    expect(r.spaceChanged).toBe(false);
    expect(a.entries.items.map((e) => e.id)).toEqual(['e1']);
    expect(a.state.value).toMatchObject({ spaceId: 'space-1' });
  });
});

describe('PrepareAccountDataUseCase', () => {
  function build() {
    const { server, clock } = setup();
    const d = device(server, clock);
    const uc = new PrepareAccountDataUseCase(d.types, d.entries, d.reminders, d.state);
    return { server, clock, d, uc };
  }

  it('los datos sin dueño (antes del primer login) se quedan para la cuenta que entra', async () => {
    const { d, uc } = build();
    d.entries.items = [entry('e1', '2026-12-18T08:00:00Z')];
    expect(await uc.execute('user-1')).toBe(false);
    expect(d.entries.items.length).toBe(1);
  });

  it('con la misma cuenta no toca nada (conserva cambios sin subir)', async () => {
    const { d, uc } = build();
    await d.sync();
    d.entries.items = [entry('sin-subir', '2026-12-18T08:00:00Z')];
    expect(await uc.execute('user-1')).toBe(false);
    expect(d.entries.items.length).toBe(1);
  });

  it('al entrar otra cuenta vacía el dispositivo y luego baja solo los datos de esa cuenta', async () => {
    const { server, clock, d, uc } = build();
    d.entries.items = [entry('de-user-1', '2026-12-18T08:00:00Z')];
    d.reminders.items = [{ id: 'r1', name: 'Vitamina', intervalMinutes: 60, anchor: new Date('2026-12-18T08:00:00Z') }];
    await d.sync();

    // user-2 ya tiene datos propios en el servidor (otro servidor = otra cuenta).
    const server2 = new FakeServer();
    const other = device(server2, clock);
    other.entries.items = [entry('de-user-2', '2026-12-18T09:00:00Z')];
    await other.sync();

    expect(await uc.execute('user-2')).toBe(true);
    expect([d.entries.items, d.reminders.items, d.types.items]).toEqual([[], [], []]);
    expect(d.state.value).toEqual({ userId: 'user-2', spaceId: null, revision: 0, fingerprints: {} });

    // Tras recargar se vuelven a sembrar las categorías por defecto y se sincroniza con user-2.
    d.types.items = [BREAST, NAP];
    await new SyncUseCase(d.types, d.entries, d.reminders, server2, d.state, clock).execute('user-2');
    expect(d.entries.items.map((e) => e.id)).toEqual(['de-user-2']);
    expect(server.live('entry').map((v) => v.id)).toEqual(['de-user-1']);
  });
});
