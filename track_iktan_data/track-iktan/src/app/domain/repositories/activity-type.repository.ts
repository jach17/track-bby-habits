import { ActivityType } from '../models/activity-type.model';

/** Puerto de persistencia de tipos de actividad. */
export abstract class ActivityTypeRepository {
  abstract getAll(): Promise<ActivityType[]>;
  abstract add(type: ActivityType): Promise<void>;
  abstract remove(id: string): Promise<void>;
  /** Reemplaza la definición de un tipo existente (mismo id). */
  abstract update(type: ActivityType): Promise<void>;
  /** Reemplaza toda la colección (usado para sembrar valores por defecto). */
  abstract replaceAll(types: ActivityType[]): Promise<void>;
}
