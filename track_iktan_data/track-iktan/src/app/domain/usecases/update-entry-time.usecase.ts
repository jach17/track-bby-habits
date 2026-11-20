import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { Clock } from '../services/clock';

export interface UpdateEntryTimeInput {
  id: string;
  start: Date;
}

/** Cambia la hora de inicio y desplaza el fin para conservar la duración. */
export class UpdateEntryTimeUseCase {
  constructor(
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
  ) {}

  async execute({ id, start }: UpdateEntryTimeInput): Promise<ActivityEntry> {
    if (Number.isNaN(start.getTime())) throw new DomainError('La fecha no es válida.');
    if (start.getTime() > this.clock.now().getTime()) {
      throw new DomainError('La hora no puede estar en el futuro.');
    }

    const current = (await this.entries.getAll()).find((e) => e.id === id);
    if (!current) throw new DomainError('El registro no existe.');

    const duration = current.end ? current.end.getTime() - current.start.getTime() : null;
    const updated: ActivityEntry = {
      ...current,
      start,
      end: duration === null ? null : new Date(start.getTime() + duration),
    };
    await this.entries.update(updated);
    return updated;
  }
}
