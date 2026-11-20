import { ActivityMode, ActivityType } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { IdGenerator } from '../services/id-generator';

export interface CreateActivityTypeInput {
  name: string;
  mode: ActivityMode;
  icon?: string;
  options?: readonly string[];
}

const DEFAULT_ICON = '⭐';

export class CreateActivityTypeUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: CreateActivityTypeInput): Promise<ActivityType> {
    const name = input.name.trim();
    if (!name) throw new DomainError('El nombre es obligatorio.');

    const existing = await this.types.getAll();
    if (existing.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      throw new DomainError(`Ya existe una actividad llamada "${name}".`);
    }

    const seen = new Set<string>();
    const options = (input.options ?? [])
      .map((o) => o.trim())
      .filter((o) => {
        const key = o.toLowerCase();
        if (!o || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const type: ActivityType = {
      id: this.ids.next(),
      name,
      icon: input.icon?.trim() || DEFAULT_ICON,
      mode: input.mode,
      options,
    };
    await this.types.add(type);
    return type;
  }
}
