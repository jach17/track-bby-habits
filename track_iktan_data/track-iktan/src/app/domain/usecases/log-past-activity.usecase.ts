import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { resolvePastTiming } from '../rules/past-timing';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface LogPastActivityInput {
  typeId: string;
  option?: string | null;
  start: Date;
  /** Obligatorio para tipos span; se ignora en instant. */
  end?: Date | null;
  note?: string | null;
}

/** Registra manualmente una actividad ya ocurrida (completa, nunca "en curso"). */
export class LogPastActivityUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ typeId, option = null, start, end = null, note = null }: LogPastActivityInput): Promise<ActivityEntry> {
    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (type.options.length > 0 && (!option || !type.options.includes(option))) {
      throw new DomainError('Selecciona una descripción válida.');
    }

    const finish = resolvePastTiming(type.mode, start, end, this.clock.now());

    const entry: ActivityEntry = {
      id: this.ids.next(),
      typeId,
      option: type.options.length > 0 ? option : null,
      start,
      end: finish,
      ...(note?.trim() ? { note: note.trim() } : {}),
    };
    await this.entries.add(entry);
    return entry;
  }
}
