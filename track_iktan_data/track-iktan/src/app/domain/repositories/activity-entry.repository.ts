import { ActivityEntry } from '../models/activity-entry.model';

/** Puerto de persistencia de registros de actividad. */
export abstract class ActivityEntryRepository {
  abstract getAll(): Promise<ActivityEntry[]>;
  abstract add(entry: ActivityEntry): Promise<void>;
  abstract update(entry: ActivityEntry): Promise<void>;
  abstract remove(id: string): Promise<void>;
  /** Reemplaza toda la colección (migraciones). */
  abstract replaceAll(entries: ActivityEntry[]): Promise<void>;
}
