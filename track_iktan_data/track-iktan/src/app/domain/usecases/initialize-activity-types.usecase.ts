import { ActivityType } from '../models/activity-type.model';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';

/** Devuelve los tipos guardados; en el primer arranque siembra los valores por defecto. */
export class InitializeActivityTypesUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly defaults: readonly ActivityType[],
  ) {}

  async execute(): Promise<ActivityType[]> {
    const existing = await this.types.getAll();
    if (existing.length > 0) return existing;
    const seeded = [...this.defaults];
    await this.types.replaceAll(seeded);
    return seeded;
  }
}
