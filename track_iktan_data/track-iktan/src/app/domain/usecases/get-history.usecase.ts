import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';

/** Registros ordenados del más reciente al más antiguo. */
export class GetHistoryUseCase {
  constructor(private readonly entries: ActivityEntryRepository) {}

  async execute(): Promise<ActivityEntry[]> {
    const all = await this.entries.getAll();
    return [...all].sort((a, b) => b.start.getTime() - a.start.getTime());
  }
}
