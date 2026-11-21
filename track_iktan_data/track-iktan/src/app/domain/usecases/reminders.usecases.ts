import { Reminder } from '../models/reminder.model';
import { DomainError } from '../errors/domain-error';
import { dueAt } from '../rules/reminder-status';
import { ReminderRepository } from '../repositories/reminder.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export const MAX_INTERVAL_MINUTES = 30 * 24 * 60;
const lc = (s: string) => s.trim().toLowerCase();

function validate(name: string, intervalMinutes: number, others: readonly Reminder[]): string {
  const clean = name.trim();
  if (!clean) throw new DomainError('El nombre es obligatorio.');
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1) {
    throw new DomainError('El intervalo debe ser de al menos 1 minuto.');
  }
  if (intervalMinutes > MAX_INTERVAL_MINUTES) throw new DomainError('El intervalo máximo es de 30 días.');
  if (others.some((r) => lc(r.name) === lc(clean))) throw new DomainError(`Ya existe un recordatorio llamado "${clean}".`);
  return clean;
}

export interface ReminderInput {
  name: string;
  intervalMinutes: number;
}

/** Crea un recordatorio; la cuenta empieza ahora. */
export class CreateReminderUseCase {
  constructor(
    private readonly reminders: ReminderRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(input: ReminderInput): Promise<Reminder> {
    const name = validate(input.name, input.intervalMinutes, await this.reminders.getAll());
    const reminder: Reminder = { id: this.ids.next(), name, intervalMinutes: input.intervalMinutes, anchor: this.clock.now() };
    await this.reminders.add(reminder);
    return reminder;
  }
}

/** Cambia nombre e intervalo; conserva el punto de partida de la cuenta. */
export class UpdateReminderUseCase {
  constructor(private readonly reminders: ReminderRepository) {}

  async execute(input: ReminderInput & { id: string }): Promise<Reminder> {
    const all = await this.reminders.getAll();
    const current = all.find((r) => r.id === input.id);
    if (!current) throw new DomainError('El recordatorio no existe.');
    const name = validate(input.name, input.intervalMinutes, all.filter((r) => r.id !== input.id));
    const updated: Reminder = { ...current, name, intervalMinutes: input.intervalMinutes };
    await this.reminders.update(updated);
    return updated;
  }
}

/** "Hecho": reinicia la cuenta desde ahora. */
export class MarkReminderDoneUseCase {
  constructor(
    private readonly reminders: ReminderRepository,
    private readonly clock: Clock,
  ) {}

  async execute(id: string): Promise<Reminder> {
    const current = (await this.reminders.getAll()).find((r) => r.id === id);
    if (!current) throw new DomainError('El recordatorio no existe.');
    const updated: Reminder = { ...current, anchor: this.clock.now() };
    await this.reminders.update(updated);
    return updated;
  }
}

export class DeleteReminderUseCase {
  constructor(private readonly reminders: ReminderRepository) {}

  execute(id: string): Promise<void> {
    return this.reminders.remove(id);
  }
}

/** Recordatorios ordenados por vencimiento: primero los más urgentes (o más atrasados). */
export class GetRemindersUseCase {
  constructor(private readonly reminders: ReminderRepository) {}

  async execute(): Promise<Reminder[]> {
    return [...(await this.reminders.getAll())].sort((a, b) => dueAt(a).getTime() - dueAt(b).getTime());
  }
}
