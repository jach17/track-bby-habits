import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { PreferencesDatasource } from '../datasources/preferences.datasource';
import { PreferencesActivityEntryRepository } from './preferences-activity-entry.repository';

/** Datasource en memoria: cuenta escrituras para verificar que se guarda en un solo paso. */
class MemoryDatasource extends PreferencesDatasource {
  store = new Map<string, string>();
  writes = 0;
  override async read<T>(key: string): Promise<T | null> {
    const v = this.store.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  override async write<T>(key: string, value: T): Promise<void> {
    this.writes++;
    this.store.set(key, JSON.stringify(value));
  }
}

const at = new Date('2026-12-01T08:00:00Z');
const entry = (id: string, typeId: string, option: string | null = null, end: Date | null = at): ActivityEntry => ({
  id, typeId, option, start: at, end,
});

async function build(items: ActivityEntry[]) {
  const ds = new MemoryDatasource();
  const repo = new PreferencesActivityEntryRepository(ds);
  await repo.replaceAll(items);
  ds.writes = 0;
  return { ds, repo };
}

describe('PreferencesActivityEntryRepository', () => {
  it('removeByType borra solo esa categoría (también lo que está en curso) en una escritura', async () => {
    const { ds, repo } = await build([entry('1', 'a'), entry('2', 'a', null, null), entry('3', 'b')]);

    expect(await repo.removeByType('a')).toBe(2);
    expect((await repo.getAll()).map((e) => e.id)).toEqual(['3']);
    expect(ds.writes).toBe(1);
  });

  it('removeByType sin coincidencias no escribe', async () => {
    const { ds, repo } = await build([entry('1', 'a')]);

    expect(await repo.removeByType('zzz')).toBe(0);
    expect(ds.writes).toBe(0);
  });

  it('renameOptions aplica el mapa de una vez: un intercambio no pisa registros', async () => {
    const { ds, repo } = await build([entry('1', 'f', 'Pecho'), entry('2', 'f', 'Fórmula'), entry('3', 'f', null)]);

    const n = await repo.renameOptions('f', new Map([['Pecho', 'Fórmula'], ['Fórmula', 'Pecho']]));

    expect(n).toBe(2);
    expect((await repo.getAll()).map((e) => e.option)).toEqual(['Fórmula', 'Pecho', null]);
    expect(ds.writes).toBe(1);
  });

  it('renameOptions respeta la categoría y conserva fechas y notas', async () => {
    const { repo } = await build([{ ...entry('1', 'f', 'Pecho'), note: 'izq' }, entry('2', 'otra', 'Pecho')]);

    await repo.renameOptions('f', new Map([['Pecho', 'Leche']]));

    const [a, b] = await repo.getAll();
    expect(a).toEqual({ ...entry('1', 'f', 'Leche'), note: 'izq' });
    expect(b.option).toBe('Pecho');
  });

  it('renameOptions con mapa vacío o sin coincidencias no escribe', async () => {
    const { ds, repo } = await build([entry('1', 'f', 'Pecho')]);

    expect(await repo.renameOptions('f', new Map())).toBe(0);
    expect(await repo.renameOptions('f', new Map([['Otra', 'X']]))).toBe(0);
    expect(ds.writes).toBe(0);
  });
});
