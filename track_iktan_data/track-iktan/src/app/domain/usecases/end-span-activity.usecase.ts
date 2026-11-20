import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { Clock } from '../services/clock';

/** Cierra la actividad en curso con la hora actual; la duración resulta de fin − inicio. */
export class EndSpanActivityUseCase {
  constructor(
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
  ) {}

  async execute(typeId: string): Promise<ActivityEntry> {
    const open = (await this.entries.getAll()).find((e) => e.typeId === typeId && e.end === null);
    if (!open) throw new DomainError('No hay una actividad en curso para finalizar.');
    const closed: ActivityEntry = { ...open, end: this.clock.now() };
    await this.entries.update(closed);
    return closed;
  }
}
