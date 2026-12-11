import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { ActivityEntryRepository } from '../../domain/repositories/activity-entry.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';
import { ActivityEntryDto, ActivityEntryMapper } from '../mappers/activity-entry.mapper';

const KEY = 'activity_entries';

export class PreferencesActivityEntryRepository extends ActivityEntryRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async getAll(): Promise<ActivityEntry[]> {
    const dtos = (await this.source.read<ActivityEntryDto[]>(KEY)) ?? [];
    return dtos.map(ActivityEntryMapper.toModel);
  }

  async add(entry: ActivityEntry): Promise<void> {
    await this.save([...(await this.getAll()), entry]);
  }

  async update(entry: ActivityEntry): Promise<void> {
    const all = await this.getAll();
    await this.save(all.map((e) => (e.id === entry.id ? entry : e)));
  }

  async remove(id: string): Promise<void> {
    const all = await this.getAll();
    await this.save(all.filter((e) => e.id !== id));
  }

  async removeByType(typeId: string): Promise<number> {
    const all = await this.getAll();
    const kept = all.filter((e) => e.typeId !== typeId);
    if (kept.length !== all.length) await this.save(kept);
    return all.length - kept.length;
  }

  async renameOptions(typeId: string, renames: ReadonlyMap<string, string>): Promise<number> {
    if (renames.size === 0) return 0;
    let changed = 0;
    const next = (await this.getAll()).map((e) => {
      const to = e.typeId === typeId && e.option !== null ? renames.get(e.option) : undefined;
      if (to === undefined) return e;
      changed++;
      return { ...e, option: to };
    });
    if (changed > 0) await this.save(next);
    return changed;
  }

  replaceAll(entries: ActivityEntry[]): Promise<void> {
    return this.save(entries);
  }

  private save(entries: ActivityEntry[]): Promise<void> {
    return this.source.write(KEY, entries.map(ActivityEntryMapper.toDto));
  }
}
