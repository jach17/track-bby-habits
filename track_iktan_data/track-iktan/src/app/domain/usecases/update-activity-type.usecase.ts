import { ActivityType } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';

export interface OptionEdit {
  /** Texto original de la opción; ausente si es nueva. */
  from?: string;
  /** Texto final; vacío = eliminar la opción. */
  to: string;
}

export interface UpdateActivityTypeInput {
  id: string;
  name: string;
  icon: string;
  options: readonly OptionEdit[];
}

const lc = (s: string) => s.trim().toLowerCase();

/**
 * Edita nombre, icono y opciones de una categoría. El modo (completada / inicio y fin) no cambia.
 * - Renombrar una opción actualiza también los registros existentes que la usan.
 * - Quitar una opción no borra registros: conservan su texto histórico.
 */
export class UpdateActivityTypeUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
  ) {}

  async execute(input: UpdateActivityTypeInput): Promise<ActivityType> {
    const name = input.name.trim();
    if (!name) throw new DomainError('El nombre es obligatorio.');

    const all = await this.types.getAll();
    const current = all.find((t) => t.id === input.id);
    if (!current) throw new DomainError('La actividad no existe.');
    if (all.some((t) => t.id !== current.id && lc(t.name) === lc(name))) {
      throw new DomainError(`Ya existe una actividad llamada "${name}".`);
    }

    const seen = new Set<string>();
    const options: string[] = [];
    const renames = new Map<string, string>();
    for (const edit of input.options) {
      const to = edit.to.trim();
      if (!to) continue;
      if (seen.has(lc(to))) throw new DomainError(`La opción "${to}" está repetida.`);
      seen.add(lc(to));
      options.push(to);
      if (edit.from !== undefined && edit.from !== to) renames.set(edit.from, to);
    }

    const updated: ActivityType = { ...current, name, icon: input.icon.trim() || current.icon, options };
    await this.types.update(updated);

    if (renames.size > 0) {
      const entries = await this.entries.getAll();
      await this.entries.replaceAll(
        entries.map((e) =>
          e.typeId === current.id && e.option !== null && renames.has(e.option) ? { ...e, option: renames.get(e.option)! } : e,
        ),
      );
    }
    return updated;
  }
}
