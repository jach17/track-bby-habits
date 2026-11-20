import { DomainError } from '../errors/domain-error';
import { FEEDING, FixedClock, InMemoryEntryRepository, InMemoryTypeRepository, NAP, SequenceIds } from '../../testing/fakes';
import { CreateActivityTypeUseCase } from './create-activity-type.usecase';
import { EndSpanActivityUseCase } from './end-span-activity.usecase';
import { GetHistoryUseCase } from './get-history.usecase';
import { ImportActivitiesUseCase } from './import-activities.usecase';
import { InitializeActivityTypesUseCase } from './initialize-activity-types.usecase';
import { LogInstantActivityUseCase } from './log-instant-activity.usecase';
import { LogPastActivityUseCase } from './log-past-activity.usecase';
import { StartSpanActivityUseCase } from './start-span-activity.usecase';
import { UpdateEntryTimeUseCase } from './update-entry-time.usecase';

function setup() {
  const types = new InMemoryTypeRepository([FEEDING, NAP]);
  const entries = new InMemoryEntryRepository();
  const clock = new FixedClock();
  const ids = new SequenceIds();
  return { types, entries, clock, ids };
}

describe('LogInstantActivityUseCase', () => {
  it('registra con end = start y la opción elegida', async () => {
    const { types, entries, clock, ids } = setup();
    const entry = await new LogInstantActivityUseCase(types, entries, clock, ids).execute({ typeId: 'feeding', option: 'Pecho' });
    expect(entry.end).toEqual(entry.start);
    expect(entry.option).toBe('Pecho');
    expect(entries.items.length).toBe(1);
  });

  it('rechaza opción inválida y tipos span', async () => {
    const { types, entries, clock, ids } = setup();
    const uc = new LogInstantActivityUseCase(types, entries, clock, ids);
    await expect(uc.execute({ typeId: 'feeding', option: 'Papilla' })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'nap' })).rejects.toBeInstanceOf(DomainError);
  });
});

describe('Span activities', () => {
  it('inicia con end=null y finaliza con la hora actual', async () => {
    const { types, entries, clock, ids } = setup();
    await new StartSpanActivityUseCase(types, entries, clock, ids).execute({ typeId: 'nap' });
    expect(entries.items[0].end).toBeNull();

    clock.current = new Date('2026-01-01T13:30:00');
    const closed = await new EndSpanActivityUseCase(entries, clock).execute('nap');
    expect(closed.end).toEqual(clock.current);
  });

  it('no permite dos spans abiertos del mismo tipo', async () => {
    const { types, entries, clock, ids } = setup();
    const start = new StartSpanActivityUseCase(types, entries, clock, ids);
    await start.execute({ typeId: 'nap' });
    await expect(start.execute({ typeId: 'nap' })).rejects.toBeInstanceOf(DomainError);
  });

  it('no permite finalizar si no hay uno en curso', async () => {
    const { entries, clock } = setup();
    await expect(new EndSpanActivityUseCase(entries, clock).execute('nap')).rejects.toBeInstanceOf(DomainError);
  });
});

describe('CreateActivityTypeUseCase', () => {
  it('crea con opciones limpias y sin duplicados', async () => {
    const { types, ids } = setup();
    const t = await new CreateActivityTypeUseCase(types, ids).execute({ name: ' Medicina ', mode: 'instant', options: ['Gotas', ' gotas'.trim(), '', 'Jarabe'] });
    expect(t.name).toBe('Medicina');
    expect(t.options).toEqual(['Gotas', 'Jarabe']);
  });

  it('rechaza nombre vacío o repetido (sin distinguir mayúsculas)', async () => {
    const { types, ids } = setup();
    const uc = new CreateActivityTypeUseCase(types, ids);
    await expect(uc.execute({ name: '  ', mode: 'instant' })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ name: 'alimento', mode: 'instant' })).rejects.toBeInstanceOf(DomainError);
  });
});

describe('UpdateEntryTimeUseCase', () => {
  it('conserva la duración de un span al mover el inicio', async () => {
    const { types, entries, clock, ids } = setup();
    await new StartSpanActivityUseCase(types, entries, clock, ids).execute({ typeId: 'nap' });
    clock.current = new Date('2026-01-01T13:00:00');
    await new EndSpanActivityUseCase(entries, clock).execute('nap');

    const id = entries.items[0].id;
    const updated = await new UpdateEntryTimeUseCase(entries, clock).execute({ id, start: new Date('2026-01-01T10:00:00') });
    expect(updated.end).toEqual(new Date('2026-01-01T11:00:00'));
  });

  it('rechaza horas futuras', async () => {
    const { types, entries, clock, ids } = setup();
    const e = await new LogInstantActivityUseCase(types, entries, clock, ids).execute({ typeId: 'feeding', option: 'Pecho' });
    await expect(new UpdateEntryTimeUseCase(entries, clock).execute({ id: e.id, start: new Date('2026-01-02T00:00:00') })).rejects.toBeInstanceOf(DomainError);
  });
});

describe('GetHistoryUseCase / InitializeActivityTypesUseCase', () => {
  it('ordena del más reciente al más antiguo', async () => {
    const { types, entries, clock, ids } = setup();
    const log = new LogInstantActivityUseCase(types, entries, clock, ids);
    await log.execute({ typeId: 'feeding', option: 'Pecho' });
    clock.current = new Date('2026-01-01T15:00:00');
    await log.execute({ typeId: 'feeding', option: 'Fórmula' });
    const history = await new GetHistoryUseCase(entries).execute();
    expect(history.map((h) => h.option)).toEqual(['Fórmula', 'Pecho']);
  });

  it('siembra defaults solo si está vacío', async () => {
    const empty = new InMemoryTypeRepository();
    expect((await new InitializeActivityTypesUseCase(empty, [FEEDING]).execute()).length).toBe(1);
    const filled = new InMemoryTypeRepository([NAP]);
    expect((await new InitializeActivityTypesUseCase(filled, [FEEDING]).execute())[0].id).toBe('nap');
  });
});

describe('LogPastActivityUseCase', () => {
  it('registra un instant pasado con end = start', async () => {
    const { types, entries, clock, ids } = setup();
    const start = new Date('2025-12-30T08:00:00');
    const e = await new LogPastActivityUseCase(types, entries, clock, ids).execute({ typeId: 'feeding', option: 'Pecho', start });
    expect(e.start).toEqual(start);
    expect(e.end).toEqual(start);
  });

  it('registra una siesta pasada ya cerrada', async () => {
    const { types, entries, clock, ids } = setup();
    const e = await new LogPastActivityUseCase(types, entries, clock, ids).execute({
      typeId: 'nap', start: new Date('2025-12-30T13:00:00'), end: new Date('2025-12-30T14:30:00'),
    });
    expect(e.end).not.toBeNull();
  });

  it('valida futuro, fin faltante/anterior y opción', async () => {
    const { types, entries, clock, ids } = setup();
    const uc = new LogPastActivityUseCase(types, entries, clock, ids);
    const past = new Date('2025-12-30T10:00:00');
    await expect(uc.execute({ typeId: 'feeding', option: 'Pecho', start: new Date('2026-02-01T00:00:00') })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'nap', start: past })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'nap', start: past, end: new Date('2025-12-30T09:00:00') })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'feeding', start: past })).rejects.toBeInstanceOf(DomainError);
  });
});

describe('ImportActivitiesUseCase', () => {
  function build() {
    const { types, entries, clock, ids } = setup();
    const logPast = new LogPastActivityUseCase(types, entries, clock, ids);
    return { entries, uc: new ImportActivitiesUseCase(types, entries, logPast) };
  }

  it('importa filas válidas, ignora mayúsculas en tipo/opción y reporta las inválidas', async () => {
    const { entries, uc } = build();
    const json = JSON.stringify({
      activities: [
        { type: 'alimento', option: 'pecho', start: '2025-12-30T08:00' },
        { type: 'Siesta', start: '2025-12-30T13:00', end: '2025-12-30T14:00' },
        { type: 'Inexistente', start: '2025-12-30T13:00' },
        { type: 'Siesta', start: '2025-12-30T15:00' },
        { type: 'Alimento', option: 'Pecho', start: '30/12/2025' },
      ],
    });
    const r = await uc.execute(json);
    expect(r.imported).toBe(2);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(entries.items.find((e) => e.typeId === 'feeding')?.option).toBe('Pecho');
  });

  it('no duplica al re-importar el mismo archivo', async () => {
    const { entries, uc } = build();
    const json = JSON.stringify([{ type: 'Alimento', option: 'Pecho', start: '2025-12-30T08:00' }]);
    await uc.execute(json);
    const second = await uc.execute(json);
    expect(second.duplicates).toBe(1);
    expect(second.imported).toBe(0);
    expect(entries.items.length).toBe(1);
  });

  it('rechaza JSON inválido o sin lista', async () => {
    const { uc } = build();
    await expect(uc.execute('{no json')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('{"foo":1}')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('[]')).rejects.toBeInstanceOf(DomainError);
  });
});
