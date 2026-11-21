import { ActivityType } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';

export interface AddTypeOptionInput {
  typeId: string;
  option: string;
}

/** Agrega una descripción (opción) a una categoría existente. */
export class AddTypeOptionUseCase {
  constructor(private readonly types: ActivityTypeRepository) {}

  async execute({ typeId, option }: AddTypeOptionInput): Promise<ActivityType> {
    const value = option.trim();
    if (!value) throw new DomainError('La opción no puede estar vacía.');

    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (type.options.some((o) => o.toLowerCase() === value.toLowerCase())) {
      throw new DomainError(`"${value}" ya existe en ${type.name}.`);
    }

    const updated: ActivityType = { ...type, options: [...type.options, value] };
    await this.types.update(updated);
    return updated;
  }
}
