import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { ReminderRepository } from '../repositories/reminder.repository';
import { SyncStateRepository } from '../repositories/sync-state.repository';

/**
 * Los datos del dispositivo pertenecen a una sola cuenta: la primera que sincronizó en él.
 * Al entrar con otra cuenta se vacía el almacenamiento local (la nueva cuenta baja los suyos del servidor);
 * los datos de la cuenta anterior ya están en el servidor salvo cambios que no alcanzaron a subirse.
 * Datos creados antes de iniciar sesión por primera vez (sin dueño) se quedan y los adopta esta cuenta.
 * Devuelve true si se vació el almacenamiento.
 */
export class PrepareAccountDataUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly reminders: ReminderRepository,
    private readonly state: SyncStateRepository,
  ) {}

  async execute(userId: string): Promise<boolean> {
    const owner = (await this.state.get())?.userId ?? null;
    if (owner === null || owner === userId) return false;

    await this.entries.replaceAll([]);
    await this.reminders.replaceAll([]);
    await this.types.replaceAll([]); // se vuelven a sembrar las categorías por defecto al recargar
    await this.state.save({ userId, spaceId: null, revision: 0, fingerprints: {} });
    return true;
  }
}
