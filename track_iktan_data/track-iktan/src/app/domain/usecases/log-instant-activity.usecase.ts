import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface LogInstantActivityInput {
  typeId: string;
  option?: string | null;
}

export class LogInstantActivityUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ typeId, option = null }: LogInstantActivityInput): Promise<ActivityEntry> {
    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (type.mode !== 'instant') throw new DomainError(`"${type.name}" requiere inicio y fin.`);
    if (type.options.length > 0 && (!option || !type.options.includes(option))) {
      throw new DomainError('Selecciona una descripción válida.');
    }

    const now = this.clock.now();
    const entry: ActivityEntry = {
      id: this.ids.next(),
      typeId,
      option: type.options.length > 0 ? option : null,
      start: now,
      end: now,
    };
    await this.entries.add(entry);
    return entry;
  }
}
