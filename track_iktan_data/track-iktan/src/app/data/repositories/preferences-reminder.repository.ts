import { Reminder } from '../../domain/models/reminder.model';
import { ReminderRepository } from '../../domain/repositories/reminder.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';
import { ReminderDto, ReminderMapper } from '../mappers/reminder.mapper';

const KEY = 'reminders';

export class PreferencesReminderRepository extends ReminderRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async getAll(): Promise<Reminder[]> {
    return ((await this.source.read<ReminderDto[]>(KEY)) ?? []).map(ReminderMapper.toModel);
  }

  async add(reminder: Reminder): Promise<void> {
    await this.save([...(await this.getAll()), reminder]);
  }

  async update(reminder: Reminder): Promise<void> {
    await this.save((await this.getAll()).map((r) => (r.id === reminder.id ? reminder : r)));
  }

  async remove(id: string): Promise<void> {
    await this.save((await this.getAll()).filter((r) => r.id !== id));
  }

  replaceAll(reminders: Reminder[]): Promise<void> {
    return this.save(reminders);
  }

  private save(reminders: Reminder[]): Promise<void> {
    return this.source.write(KEY, reminders.map(ReminderMapper.toDto));
  }
}
