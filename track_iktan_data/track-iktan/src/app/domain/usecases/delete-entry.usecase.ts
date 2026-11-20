import { ActivityEntryRepository } from '../repositories/activity-entry.repository';

export class DeleteEntryUseCase {
  constructor(private readonly entries: ActivityEntryRepository) {}

  execute(id: string): Promise<void> {
    return this.entries.remove(id);
  }
}
