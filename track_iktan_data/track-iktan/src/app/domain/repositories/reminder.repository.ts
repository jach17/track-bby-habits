import { Reminder } from '../models/reminder.model';

/** Puerto de persistencia de recordatorios. */
export abstract class ReminderRepository {
  abstract getAll(): Promise<Reminder[]>;
  abstract add(reminder: Reminder): Promise<void>;
  abstract update(reminder: Reminder): Promise<void>;
  abstract remove(id: string): Promise<void>;
  /** Reemplaza toda la colección (sincronización). */
  abstract replaceAll(reminders: Reminder[]): Promise<void>;
}
