import { Reminder } from '../models/reminder.model';

export interface ReminderStatus {
  dueAt: Date;
  overdue: boolean;
  /** Milisegundos que faltan (si no está atrasado) o que lleva de atraso (si lo está). */
  ms: number;
}

export function dueAt(reminder: Reminder): Date {
  return new Date(reminder.anchor.getTime() + reminder.intervalMinutes * 60_000);
}

/** Estado frente a `now`. En el instante exacto de vencimiento ya cuenta como atrasado (0 s). */
export function reminderStatus(reminder: Reminder, now: Date): ReminderStatus {
  const due = dueAt(reminder);
  const diff = due.getTime() - now.getTime();
  return diff > 0 ? { dueAt: due, overdue: false, ms: diff } : { dueAt: due, overdue: true, ms: Math.abs(diff) };
}
