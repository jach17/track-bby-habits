import { DomainError } from '../errors/domain-error';
import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityType } from '../models/activity-type.model';
import { CapturingExporter, InMemorySchemaVersion } from '../../testing/fakes';
import { FEEDING, FixedClock, InMemoryEntryRepository, InMemoryTypeRepository, NAP, SequenceIds } from '../../testing/fakes';
import { AddTypeOptionUseCase } from './add-type-option.usecase';
import { DeleteActivityTypeUseCase } from './delete-activity-type.usecase';
import { ExportHistoryCsvUseCase } from './export-history-csv.usecase';
import { UpdateActivityTypeUseCase } from './update-activity-type.usecase';
import { MigrateCategoriesUseCase } from './migrate-categories.usecase';
import { CreateActivityTypeUseCase } from './create-activity-type.usecase';
import { GetHistoryUseCase } from './get-history.usecase';
import { ImportActivitiesUseCase } from './import-activities.usecase';
import { InitializeActivityTypesUseCase } from './initialize-activity-types.usecase';
import { LogInstantActivityUseCase } from './log-instant-activity.usecase';
import { LogPastActivityUseCase } from './log-past-activity.usecase';
import { EndSpanActivityUseCase } from './end-span-activity.usecase';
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
  it('inicia con end=null y finaliza con la hora actual (duración = fin − inicio)', async () => {
    const { types, entries, clock, ids } = setup();
    await new StartSpanActivityUseCase(types, entries, clock, ids).execute({ typeId: 'nap' });
    expect(entries.items[0].end).toBeNull();

    clock.current = new Date('2026-01-01T13:30:00');
    const closed = await new EndSpanActivityUseCase(entries, clock).execute('nap');
    expect(closed.end).toEqual(clock.current);
    expect(closed.end!.getTime() - closed.start.getTime()).toBe(90 * 60_000);
  });

  it('no permite dos en curso del mismo tipo ni finalizar sin iniciar', async () => {
    const { types, entries, clock, ids } = setup();
    const start = new StartSpanActivityUseCase(types, entries, clock, ids);
    await expect(new EndSpanActivityUseCase(entries, clock).execute('nap')).rejects.toBeInstanceOf(DomainError);
    await start.execute({ typeId: 'nap' });
    await expect(start.execute({ typeId: 'nap' })).rejects.toBeInstanceOf(DomainError);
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
  it('conserva la duración de una siesta al mover el inicio', async () => {
    const { types, entries, clock, ids } = setup();
    const e = await new LogPastActivityUseCase(types, entries, clock, ids).execute({
      typeId: 'nap', start: new Date('2026-01-01T10:00:00'), end: new Date('2026-01-01T11:00:00'),
    });
    const updated = await new UpdateEntryTimeUseCase(entries, clock).execute({ id: e.id, start: new Date('2026-01-01T08:00:00') });
    expect(updated.end).toEqual(new Date('2026-01-01T09:00:00'));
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
    return { types, entries, uc: new ImportActivitiesUseCase(types, entries, clock, ids) };
  }

  it('importa filas válidas, ignora mayúsculas y reporta las inválidas', async () => {
    const { entries, uc } = build();
    const r = await uc.execute(JSON.stringify({
      activities: [
        { type: 'alimento', option: 'pecho', start: '2025-12-30T08:00' },
        { type: 'Siesta', start: '2025-12-30T13:00', end: '2025-12-30T14:00' },
        { type: 'Siesta', start: '2025-12-30T15:00' },
        { type: 'Alimento', option: 'Pecho', start: '30/12/2025' },
        { type: 'Alimento', start: '2025-12-30T09:00' },
      ],
    }));
    expect(r.imported).toBe(2);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(entries.items.find((e) => e.typeId === 'feeding')?.option).toBe('Pecho');
  });

  it('crea categorías nuevas, agrega opciones nuevas y guarda las notas', async () => {
    const { types, entries, uc } = build();
    const r = await uc.execute(JSON.stringify({
      activities: [
        { type: 'Medicamento', option: 'Cedax (ceftibuteno)', start: '2025-12-30T16:30', note: '1 ml vía oral — toma 5 de 10' },
        { type: 'Alimento', option: 'Pecho y fórmula', start: '2025-12-31T01:30', note: '20 ml + 30 ml' },
        { type: 'Alimento', option: 'Pecho', start: '2025-12-31T04:24' },
      ],
    }));
    expect(r.errors).toEqual([]);
    expect(r.createdTypes).toEqual(['Medicamento']);
    expect(r.addedOptions).toBe(1);

    const med = types.items.find((t) => t.name === 'Medicamento')!;
    expect(med.mode).toBe('instant');
    expect(med.options).toEqual(['Cedax (ceftibuteno)']);
    expect(types.items.find((t) => t.id === 'feeding')!.options).toEqual(['Pecho', 'Fórmula', 'Pecho y fórmula']);
    expect(entries.items.find((e) => e.typeId === med.id)?.note).toBe('1 ml vía oral — toma 5 de 10');
    expect(entries.items.length).toBe(3);
  });

  it('infiere modo span en categorías nuevas cuando las filas traen end', async () => {
    const { types, uc } = build();
    await uc.execute(JSON.stringify([{ type: 'Baño', start: '2025-12-30T19:00', end: '2025-12-30T19:20' }]));
    expect(types.items.find((t) => t.name === 'Baño')!.mode).toBe('span');
  });

  it('la sección "types" define icono, modo y opciones', async () => {
    const { types, uc } = build();
    await uc.execute(JSON.stringify({
      types: [{ name: 'Medicamento', icon: '💊', mode: 'instant', options: ['Gotas', 'Jarabe'] }],
      activities: [{ type: 'medicamento', option: 'jarabe', start: '2025-12-30T10:00' }],
    }));
    const med = types.items.find((t) => t.name === 'Medicamento')!;
    expect(med.icon).toBe('💊');
    expect(med.options).toEqual(['Gotas', 'Jarabe']);
  });

  it('una fila inválida no crea categorías ni opciones', async () => {
    const { types, uc } = build();
    const r = await uc.execute(JSON.stringify([
      { type: 'Fantasma', start: '2030-01-01T10:00' },
      { type: 'Alimento', option: 'Papilla', start: '2030-01-01T10:00' },
    ]));
    expect(r.errors.length).toBe(2);
    expect(types.items.some((t) => t.name === 'Fantasma')).toBe(false);
    expect(types.items.find((t) => t.id === 'feeding')!.options).toEqual(['Pecho', 'Fórmula']);
  });

  it('plan() no guarda nada hasta apply()', async () => {
    const { types, entries, uc } = build();
    const plan = await uc.plan(JSON.stringify([{ type: 'Medicamento', option: 'Gotas', start: '2025-12-30T10:00' }]));
    expect(plan.newTypes.length).toBe(1);
    expect(types.items.length).toBe(2);
    expect(entries.items.length).toBe(0);
    await uc.apply(plan);
    expect(types.items.length).toBe(3);
    expect(entries.items.length).toBe(1);
  });

  it('no duplica al re-importar el mismo archivo', async () => {
    const { entries, types, uc } = build();
    const json = JSON.stringify([{ type: 'Medicamento', option: 'Gotas', start: '2025-12-30T08:00' }]);
    await uc.execute(json);
    const second = await uc.execute(json);
    expect(second.duplicates).toBe(1);
    expect(second.imported).toBe(0);
    expect(entries.items.length).toBe(1);
    expect(types.items.filter((t) => t.name === 'Medicamento').length).toBe(1);
  });

  it('rechaza JSON inválido o sin lista', async () => {
    const { uc } = build();
    await expect(uc.execute('{no json')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('{"foo":1}')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('[]')).rejects.toBeInstanceOf(DomainError);
  });
});

describe('AddTypeOptionUseCase', () => {
  it('agrega la opción y rechaza vacías o repetidas', async () => {
    const { types } = setup();
    const uc = new AddTypeOptionUseCase(types);
    const updated = await uc.execute({ typeId: 'feeding', option: ' Papilla ' });
    expect(updated.options).toEqual(['Pecho', 'Fórmula', 'Papilla']);
    expect(types.items.find((t) => t.id === 'feeding')!.options).toContain('Papilla');
    await expect(uc.execute({ typeId: 'feeding', option: 'pecho' })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'feeding', option: '  ' })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ typeId: 'nope', option: 'x' })).rejects.toBeInstanceOf(DomainError);
  });
});

describe('MigrateCategoriesUseCase (separar Pecho/Fórmula y Pipí/Popó)', () => {
  const OLD_FEEDING: ActivityType = { id: 'default-feeding', name: 'Alimento', icon: '🍼', mode: 'instant', options: ['Pecho', 'Fórmula'] };
  const OLD_DIAPER: ActivityType = { id: 'default-diaper', name: 'Pañal', icon: '🧷', mode: 'instant', options: ['Pipí', 'Popó'] };
  const entry = (id: string, typeId: string, option: string | null): ActivityEntry => ({
    id, typeId, option, start: new Date('2025-12-30T08:00:00'), end: new Date('2025-12-30T08:00:00'),
  });

  function build(types: ActivityType[], entries: ActivityEntry[], version = 0) {
    const t = new InMemoryTypeRepository(types);
    const e = new InMemoryEntryRepository(entries);
    const v = new InMemorySchemaVersion(version);
    return { t, e, v, uc: new MigrateCategoriesUseCase(t, e, v) };
  }

  it('crea una categoría por opción, reasigna los registros y elimina las originales vacías', async () => {
    const { t, e, v, uc } = build(
      [OLD_FEEDING, OLD_DIAPER, NAP],
      [entry('1', 'default-feeding', 'Pecho'), entry('2', 'default-feeding', 'Fórmula'), entry('3', 'default-diaper', 'Popó')],
    );
    expect(await uc.execute()).toBe(true);

    expect(t.items.map((x) => x.name)).toEqual(['Pecho', 'Fórmula', 'Pipí', 'Popó', 'Siesta']);
    expect(t.items.every((x) => x.options.length === 0)).toBe(true);
    expect(e.items.map((x) => [x.typeId, x.option])).toEqual([
      ['default-breast', null], ['default-formula', null], ['default-poop', null],
    ]);
    expect(v.value).toBe(2);
  });

  it('conserva la categoría original si le quedan opciones o registros', async () => {
    const withExtra = { ...OLD_FEEDING, options: ['Pecho', 'Fórmula', 'Pecho y fórmula'] };
    const { t, e, uc } = build([withExtra], [entry('1', 'default-feeding', 'Pecho y fórmula'), entry('2', 'default-feeding', 'Pecho')]);
    await uc.execute();
    expect(t.items.map((x) => x.name)).toEqual(['Pecho', 'Fórmula', 'Alimento']);
    expect(t.items.find((x) => x.name === 'Alimento')!.options).toEqual(['Pecho y fórmula']);
    expect(e.items.find((x) => x.id === '1')!.typeId).toBe('default-feeding');
    expect(e.items.find((x) => x.id === '2')!.typeId).toBe('default-breast');
  });

  it('reutiliza una categoría que ya se llame igual', async () => {
    const mine: ActivityType = { id: 'mine', name: 'pecho', icon: '⭐', mode: 'instant', options: [] };
    const { t, e, uc } = build([OLD_FEEDING, mine], [entry('1', 'default-feeding', 'Pecho')]);
    await uc.execute();
    expect(t.items.filter((x) => x.name.toLowerCase() === 'pecho').length).toBe(1);
    expect(e.items[0].typeId).toBe('mine');
  });

  it('es idempotente y en instalación nueva solo registra la versión', async () => {
    const first = build([OLD_FEEDING], [entry('1', 'default-feeding', 'Pecho')]);
    await first.uc.execute();
    const snapshot = JSON.stringify(first.t.items);
    expect(await first.uc.execute()).toBe(false);
    expect(JSON.stringify(first.t.items)).toBe(snapshot);

    const fresh = build([], []);
    expect(await fresh.uc.execute()).toBe(false);
    expect(fresh.v.value).toBe(2);
  });
});

describe('ImportActivitiesUseCase con categorías separadas', () => {
  it('"Alimento"+"Pecho" del formato anterior se registra en la categoría "Pecho"', async () => {
    const breast: ActivityType = { id: 'default-breast', name: 'Pecho', icon: '🤱', mode: 'instant', options: [] };
    const { types, entries, clock, ids } = setup();
    types.items = [breast];
    const uc = new ImportActivitiesUseCase(types, entries, clock, ids);
    const r = await uc.execute(JSON.stringify([{ type: 'Alimento', option: 'Pecho', start: '2025-12-30T08:00', note: 'x' }]));
    expect(r.errors).toEqual([]);
    expect(r.createdTypes).toEqual([]);
    expect(entries.items[0]).toMatchObject({ typeId: 'default-breast', option: null, note: 'x' });
    expect(types.items.length).toBe(1);
  });
});

describe('ImportActivitiesUseCase desde CSV', () => {
  // Mismo formato que genera ExportHistoryCsvUseCase (BOM, CRLF, encabezado en español).
  const HEADER = 'Fecha,Inicio,Fin,Duración (min),Categoría,Opción,Nota';
  const csv = (...lines: string[]) => '﻿' + [HEADER, ...lines].join('\r\n') + '\r\n';

  function build() {
    const { types, entries, clock, ids } = setup();
    return { types, entries, clock, ids, uc: new ImportActivitiesUseCase(types, entries, clock, ids) };
  }

  it('importa el historial exportado: categorías nuevas, opciones, span de varios días y pañales', async () => {
    const { types, entries, uc } = build();
    const r = await uc.execute(csv(
      '2025-12-10,21:17,,,Pecho,,',
      '2025-12-10,21:23,2025-12-13 00:33,3070,Vigilia,,',
      '2025-12-10,21:38,,,Reflujo,Regresa leche,',
      '2025-12-11,00:24,,,Popó,,',
      '2025-12-11,00:24,,,Pipí,,',
      '2025-12-11,08:00,,,Alimento,Fórmula,"60 ml, tibia"',
      '2025-12-11,13:00,14:30,90,Siesta,,',
    ));

    expect(r.errors).toEqual([]);
    expect(r.imported).toBe(7);
    expect(r.createdTypes).toEqual(['Pecho', 'Vigilia', 'Reflujo', 'Popó', 'Pipí']);

    const byName = (n: string) => types.items.find((t) => t.name === n)!;
    expect(byName('Vigilia').mode).toBe('span');
    expect(byName('Pecho').mode).toBe('instant');
    expect(byName('Reflujo').options).toEqual(['Regresa leche']);

    const vigilia = entries.items.find((e) => e.typeId === byName('Vigilia').id)!;
    expect(vigilia.start).toEqual(new Date('2025-12-10T21:23'));
    expect(vigilia.end).toEqual(new Date('2025-12-13T00:33'));
    expect(entries.items.find((e) => e.typeId === 'nap')!.end).toEqual(new Date('2025-12-11T14:30'));
    expect(entries.items.find((e) => e.typeId === 'feeding')).toMatchObject({ option: 'Fórmula', note: '60 ml, tibia' });
  });

  it('respeta filas repetidas del archivo y no duplica al re-importarlo', async () => {
    const { entries, uc } = build();
    const file = csv('2025-12-11,12:31,,,Pecho,,', '2025-12-11,12:31,,,Pecho,,', '2025-12-11,12:40,,,Pipí,,');
    expect((await uc.execute(file)).imported).toBe(3);

    const again = await uc.execute(file);
    expect(again.imported).toBe(0);
    expect(again.duplicates).toBe(3);
    expect(entries.items.length).toBe(3);
  });

  it('reconoce como duplicado un registro tomado en vivo (con segundos) al importar su exportación', async () => {
    const { entries, uc } = build();
    entries.items = [{ id: 'x', typeId: 'feeding', option: 'Pecho', start: new Date('2025-12-11T08:15:42'), end: new Date('2025-12-11T08:15:42') }];
    const r = await uc.execute(csv('2025-12-11,08:15,,,Alimento,Pecho,'));
    expect(r.imported).toBe(0);
    expect(r.duplicates).toBe(1);
  });

  it('ida y vuelta: lo exportado se puede importar en otro dispositivo', async () => {
    const source = build();
    source.entries.items = [
      { id: '1', typeId: 'feeding', option: 'Pecho', start: new Date('2025-12-30T08:00'), end: new Date('2025-12-30T08:00'), note: '=raro, "x"' },
      { id: '2', typeId: 'nap', option: null, start: new Date('2025-12-30T23:30'), end: new Date('2025-12-31T01:10') },
    ];
    const exporter = new CapturingExporter();
    await new ExportHistoryCsvUseCase(source.types, source.entries, exporter, source.clock).execute();

    const target = build();
    const r = await target.uc.execute(exporter.files[0].content);
    expect(r.errors).toEqual([]);
    expect(target.entries.items.map(({ typeId, option, start, end, note }) => ({ typeId, option, start, end, note })))
      .toEqual(source.entries.items.map(({ typeId, option, start, end, note }) => ({ typeId, option, start, end, note })));
  });

  it('acepta ";" como separador (Excel en español) y reporta errores con el número de línea', async () => {
    const { uc } = build();
    const r = await uc.execute([
      'Fecha;Inicio;Fin;Duración (min);Categoría;Opción;Nota',
      '2025-12-11;9:05;;;Pecho;;',
      '11/12/2025;09:05;;;Pecho;;',
      '2025-12-11;;;;Pecho;;',
      '2025-12-11;10:00;;;;;',
      '2025-12-11;13:00;;;Siesta;;',
    ].join('\n'));
    expect(r.imported).toBe(1);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6]);
    expect(r.errors[0].message).toContain('Fecha');
  });

  it('rechaza archivos que no son ni JSON ni CSV de historial', async () => {
    const { uc } = build();
    await expect(uc.execute('nombre,edad\nAna,3')).rejects.toThrow(/faltan columnas/);
    await expect(uc.execute(HEADER + '\r\n')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('  ')).rejects.toBeInstanceOf(DomainError);
  });
});

describe('UpdateActivityTypeUseCase', () => {
  const entry = (id: string, option: string | null): ActivityEntry => ({
    id, typeId: 'feeding', option, start: new Date('2025-12-30T08:00:00'), end: new Date('2025-12-30T08:00:00'),
  });

  function build() {
    const { types, entries } = setup();
    entries.items = [entry('1', 'Pecho'), entry('2', 'Fórmula')];
    return { types, entries, uc: new UpdateActivityTypeUseCase(types, entries) };
  }

  it('edita nombre e icono y propaga el renombre de opciones a los registros', async () => {
    const { types, entries, uc } = build();
    const updated = await uc.execute({
      id: 'feeding', name: ' Comida ', icon: '🍽️',
      options: [{ from: 'Pecho', to: 'Leche materna' }, { from: 'Fórmula', to: 'Fórmula' }, { to: 'Papilla' }],
    });
    expect(updated).toMatchObject({ name: 'Comida', icon: '🍽️', options: ['Leche materna', 'Fórmula', 'Papilla'] });
    expect(types.items.find((t) => t.id === 'feeding')!.mode).toBe('instant');
    expect(entries.items.map((e) => e.option)).toEqual(['Leche materna', 'Fórmula']);
    expect(entries.replaceAllCalls).toBe(0); // no reescribe todo el historial
  });

  it('solo renombra registros de la misma categoría', async () => {
    const { entries, uc } = build();
    entries.items.push({ ...entry('3', 'Pecho'), typeId: 'otra' });
    await uc.execute({ id: 'feeding', name: 'Alimento', icon: '🍼', options: [{ from: 'Pecho', to: 'Leche' }] });
    expect(entries.items.map((e) => e.option)).toEqual(['Leche', 'Fórmula', 'Pecho']);
  });

  it('quitar una opción conserva el texto histórico de sus registros', async () => {
    const { entries, uc } = build();
    await uc.execute({ id: 'feeding', name: 'Alimento', icon: '🍼', options: [{ from: 'Pecho', to: 'Pecho' }, { from: 'Fórmula', to: '' }] });
    expect(entries.items.map((e) => e.option)).toEqual(['Pecho', 'Fórmula']);
  });

  it('permite intercambiar nombres de opciones sin pisar registros', async () => {
    const { entries, uc } = build();
    await uc.execute({ id: 'feeding', name: 'Alimento', icon: '🍼', options: [{ from: 'Pecho', to: 'Fórmula' }, { from: 'Fórmula', to: 'Pecho' }] });
    expect(entries.items.map((e) => e.option)).toEqual(['Fórmula', 'Pecho']);
  });

  it('rechaza nombre vacío o repetido (de otra categoría), opciones repetidas y categorías inexistentes', async () => {
    const { uc } = build();
    const ok = [{ to: 'A' }];
    await expect(uc.execute({ id: 'feeding', name: ' ', icon: '', options: ok })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ id: 'feeding', name: 'siesta', icon: '', options: ok })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ id: 'feeding', name: 'Alimento', icon: '', options: [{ to: 'A' }, { to: 'a' }] })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ id: 'nope', name: 'X', icon: '', options: ok })).rejects.toBeInstanceOf(DomainError);
  });

  it('permite conservar el propio nombre y el icono si llega vacío', async () => {
    const { uc } = build();
    const updated = await uc.execute({ id: 'feeding', name: 'alimento', icon: '  ', options: [] });
    expect(updated.name).toBe('alimento');
    expect(updated.icon).toBe('🍼');
  });
});

describe('ExportHistoryCsvUseCase', () => {
  function build() {
    const { types, entries, clock, ids } = setup();
    const exporter = new CapturingExporter();
    return { types, entries, clock, ids, exporter, uc: new ExportHistoryCsvUseCase(types, entries, exporter, clock) };
  }

  it('exporta en orden cronológico con BOM, cabecera y duración solo para inicio/fin', async () => {
    const { types, entries, clock, ids, exporter, uc } = build();
    const log = new LogPastActivityUseCase(types, entries, clock, ids);
    await log.execute({ typeId: 'feeding', option: 'Fórmula', start: new Date('2025-12-31T10:00:00'), note: 'a, "b"' });
    await log.execute({ typeId: 'nap', start: new Date('2025-12-30T23:30:00'), end: new Date('2025-12-31T01:00:00') });
    await log.execute({ typeId: 'feeding', option: 'Pecho', start: new Date('2025-12-30T08:05:00') });

    expect(await uc.execute()).toBe(3);
    const file = exporter.files[0];
    expect(file.filename).toBe('historial-2026-01-01.csv');
    expect(file.content.startsWith('\uFEFFFecha,Inicio,Fin,Duración (min),Categoría,Opción,Nota\r\n')).toBe(true);
    expect(file.content.split('\r\n').slice(1, 4)).toEqual([
      '2025-12-30,08:05,,,Alimento,Pecho,',
      '2025-12-30,23:30,2025-12-31 01:00,90,Siesta,,',
      '2025-12-31,10:00,,,Alimento,Fórmula,"a, ""b"""',
    ]);
  });

  it('excluye actividades en curso y falla si no hay nada que exportar', async () => {
    const { types, entries, exporter, uc } = build();
    entries.items = [{ id: 'o', typeId: 'nap', option: null, start: new Date('2025-12-30T10:00:00'), end: null }];
    await expect(uc.execute()).rejects.toBeInstanceOf(DomainError);
    expect(exporter.files.length).toBe(0);
    expect(types.items.length).toBe(2);
  });
});

describe('DeleteActivityTypeUseCase', () => {
  const custom: ActivityType = { id: 'custom', name: 'Medicamento', icon: '💊', mode: 'instant', options: ['Gotas'] };
  const entry = (id: string, typeId: string, end: Date | null = new Date('2025-12-30T08:00:00')): ActivityEntry => ({
    id, typeId, option: null, start: new Date('2025-12-30T08:00:00'), end,
  });

  it('elimina la categoría y solo sus registros (también uno en curso)', async () => {
    const { types, entries } = setup();
    types.items.push(custom);
    entries.items = [entry('1', 'custom'), entry('2', 'custom', null), entry('3', 'feeding')];
    const removed = await new DeleteActivityTypeUseCase(types, entries).execute('custom');
    expect(removed).toBe(2);
    expect(types.items.map((t) => t.id)).toEqual(['feeding', 'nap']);
    expect(entries.items.map((e) => e.id)).toEqual(['3']);
    expect(entries.replaceAllCalls).toBe(0);
  });

  it('una categoría sin registros devuelve 0', async () => {
    const { types, entries } = setup();
    types.items.push(custom);
    entries.items = [entry('3', 'feeding')];
    expect(await new DeleteActivityTypeUseCase(types, entries).execute('custom')).toBe(0);
    expect(entries.items.length).toBe(1);
  });

  it('protege las categorías por defecto y rechaza ids inexistentes', async () => {
    const { types, entries } = setup();
    types.items.push({ id: 'default-nap', name: 'Siesta', icon: '😴', mode: 'span', options: [] });
    const uc = new DeleteActivityTypeUseCase(types, entries);
    await expect(uc.execute('default-nap')).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute('nope')).rejects.toBeInstanceOf(DomainError);
    expect(types.items.some((t) => t.id === 'default-nap')).toBe(true);
  });
});
