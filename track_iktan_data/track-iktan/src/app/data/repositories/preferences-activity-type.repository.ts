import { ActivityType } from '../../domain/models/activity-type.model';
import { ActivityTypeRepository } from '../../domain/repositories/activity-type.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';
import { ActivityTypeDto, ActivityTypeMapper } from '../mappers/activity-type.mapper';

const KEY = 'activity_types';

export class PreferencesActivityTypeRepository extends ActivityTypeRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async getAll(): Promise<ActivityType[]> {
    const dtos = (await this.source.read<ActivityTypeDto[]>(KEY)) ?? [];
    return dtos.map(ActivityTypeMapper.toModel);
  }

  async add(type: ActivityType): Promise<void> {
    const all = await this.getAll();
    await this.replaceAll([...all, type]);
  }

  async update(type: ActivityType): Promise<void> {
    const all = await this.getAll();
    await this.replaceAll(all.map((t) => (t.id === type.id ? type : t)));
  }

  async remove(id: string): Promise<void> {
    await this.replaceAll((await this.getAll()).filter((t) => t.id !== id));
  }

  replaceAll(types: ActivityType[]): Promise<void> {
    return this.source.write(KEY, types.map(ActivityTypeMapper.toDto));
  }
}
