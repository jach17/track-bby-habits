import { ActivityEntry } from '../models/activity-entry.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface StartSpanActivityInput {
  typeId: string;
  option?: string | null;
}

/** Marca el inicio (hora actual) de una actividad con inicio y fin. Queda "en curso" hasta finalizarla. */
export class StartSpanActivityUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute({ typeId, option = null }: StartSpanActivityInput): Promise<ActivityEntry> {
    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (type.mode !== 'span') throw new DomainError(`"${type.name}" se registra de una sola vez.`);
    if (type.options.length > 0 && (!option || !type.options.includes(option))) {
      throw new DomainError('Selecciona una descripción válida.');
    }

    const alreadyOpen = (await this.entries.getAll()).some((e) => e.typeId === typeId && e.end === null);
    if (alreadyOpen) throw new DomainError(`Ya hay un(a) "${type.name}" en curso.`);

    const entry: ActivityEntry = {
      id: this.ids.next(),
      typeId,
      option: type.options.length > 0 ? option : null,
      start: this.clock.now(),
      end: null,
    };
    await this.entries.add(entry);
    return entry;
  }
}
