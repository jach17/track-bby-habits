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

  replaceAll(entries: ActivityEntry[]): Promise<void> {
    return this.save(entries);
  }

  private save(entries: ActivityEntry[]): Promise<void> {
    return this.source.write(KEY, entries.map(ActivityEntryMapper.toDto));
  }
}
