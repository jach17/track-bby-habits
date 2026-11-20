import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface LogPastActivityInput {
  typeId: string;
  option?: string | null;
  start: Date;
  /** Obligatorio para tipos span; se ignora en instant. */
  end?: Date | null;
}

/** Registra manualmente una actividad ya ocurrida (completa, nunca "en curso"). */
export class LogPastActivityUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ typeId, option = null, start, end = null }: LogPastActivityInput): Promise<ActivityEntry> {
    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (type.options.length > 0 && (!option || !type.options.includes(option))) {
      throw new DomainError('Selecciona una descripción válida.');
    }

    const now = this.clock.now().getTime();
    if (Number.isNaN(start.getTime())) throw new DomainError('La hora de inicio no es válida.');
    if (start.getTime() > now) throw new DomainError('La hora no puede estar en el futuro.');

    let finish: Date;
    if (type.mode === 'instant') {
      finish = start;
    } else {
      if (!end || Number.isNaN(end.getTime())) throw new DomainError('Indica la hora de fin.');
      if (end.getTime() <= start.getTime()) throw new DomainError('El fin debe ser posterior al inicio.');
      if (end.getTime() > now) throw new DomainError('La hora de fin no puede estar en el futuro.');
      finish = end;
    }

    const entry: ActivityEntry = {
      id: this.ids.next(),
      typeId,
      option: type.options.length > 0 ? option : null,
      start,
      end: finish,
    };
    await this.entries.add(entry);
    return entry;
  }
}
