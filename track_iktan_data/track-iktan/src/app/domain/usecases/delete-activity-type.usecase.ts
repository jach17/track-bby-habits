import { DomainError } from '../errors/domain-error';
import { isProtectedType } from '../rules/split-default-categories';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';

/**
 * Elimina una categoría y todos sus registros (incluida una actividad en curso).
 * Las categorías por defecto están protegidas. Devuelve cuántos registros se borraron.
 */
export class DeleteActivityTypeUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
  ) {}

  async execute(typeId: string): Promise<number> {
    const type = (await this.types.getAll()).find((t) => t.id === typeId);
    if (!type) throw new DomainError('La actividad no existe.');
    if (isProtectedType(typeId)) throw new DomainError(`"${type.name}" es una categoría por defecto y no se puede eliminar.`);

    await this.types.remove(typeId);
    const all = await this.entries.getAll();
    const kept = all.filter((e) => e.typeId !== typeId);
    if (kept.length !== all.length) await this.entries.replaceAll(kept);
    return all.length - kept.length;
  }
}
