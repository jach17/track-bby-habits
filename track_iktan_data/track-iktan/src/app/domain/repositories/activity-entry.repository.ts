import { ActivityEntry } from '../models/activity-entry.model';

/** Puerto de persistencia de registros de actividad. */
export abstract class ActivityEntryRepository {
  abstract getAll(): Promise<ActivityEntry[]>;
  abstract add(entry: ActivityEntry): Promise<void>;
  abstract update(entry: ActivityEntry): Promise<void>;
  abstract remove(id: string): Promise<void>;
  /** Elimina todos los registros de una categoría (incluido uno en curso). Devuelve cuántos borró. */
  abstract removeByType(typeId: string): Promise<number>;
  /**
   * Renombra opciones de los registros de una categoría en un solo paso (`anterior -> nuevo`),
   * de modo que un intercambio (A->B y B->A) no pisa registros. Devuelve cuántos cambió.
   */
  abstract renameOptions(typeId: string, renames: ReadonlyMap<string, string>): Promise<number>;
  /** Reemplaza toda la colección (migraciones). */
  abstract replaceAll(entries: ActivityEntry[]): Promise<void>;
}
