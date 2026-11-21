import { CURRENT_SCHEMA_VERSION, splitDefaultCategories } from '../rules/split-default-categories';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { SchemaVersionRepository } from '../repositories/schema-version.repository';

/**
 * Migra datos de versiones anteriores al arrancar. Se ejecuta una sola vez por versión:
 * instalaciones nuevas (sin categorías) solo registran la versión actual.
 */
export class MigrateCategoriesUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly version: SchemaVersionRepository,
  ) {}

  /** Devuelve true si cambió algún dato. */
  async execute(): Promise<boolean> {
    if ((await this.version.get()) >= CURRENT_SCHEMA_VERSION) return false;

    let changed = false;
    const types = await this.types.getAll();
    if (types.length > 0) {
      const result = splitDefaultCategories(types, await this.entries.getAll());
      if (result.changed) {
        await this.types.replaceAll(result.types);
        await this.entries.replaceAll(result.entries);
        changed = true;
      }
    }
    await this.version.set(CURRENT_SCHEMA_VERSION);
    return changed;
  }
}
