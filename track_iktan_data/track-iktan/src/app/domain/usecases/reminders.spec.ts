import { Reminder } from '../models/reminder.model';
import { DomainError } from '../errors/domain-error';
import { reminderStatus } from '../rules/reminder-status';
import { ReminderRepository } from '../repositories/reminder.repository';
import { FixedClock, SequenceIds } from '../../testing/fakes';
import {
  CreateReminderUseCase, DeleteReminderUseCase, GetRemindersUseCase, MarkReminderDoneUseCase, UpdateReminderUseCase,
} from './reminders.usecases';

class InMemoryReminders extends ReminderRepository {
  constructor(public items: Reminder[] = []) { super(); }
  async getAll() { return [...this.items]; }
  async add(r: Reminder) { this.items.push(r); }
  async update(r: Reminder) { this.items = this.items.map((x) => (x.id === r.id ? r : x)); }
  async remove(id: string) { this.items = this.items.filter((x) => x.id !== id); }
  async replaceAll(r: Reminder[]) { this.items = [...r]; }
}

const d = (s: string) => new Date(s);
const at = (id: string, name: string, minutes: number, anchor: string): Reminder => ({ id, name, intervalMinutes: minutes, anchor: d(anchor) });

describe('reminderStatus', () => {
  const r = at('1', 'Medicina', 120, '2026-01-01T10:00:00');

  it('faltan: tiempo restante hasta anchor + intervalo', () => {
    expect(reminderStatus(r, d('2026-01-01T11:00:00'))).toMatchObject({ overdue: false, ms: 3_600_000, dueAt: d('2026-01-01T12:00:00') });
  });

  it('atrasado: tiempo transcurrido desde el vencimiento (el instante exacto ya cuenta como atraso)', () => {
    expect(reminderStatus(r, d('2026-01-01T12:00:00'))).toMatchObject({ overdue: true, ms: 0 });
    expect(reminderStatus(r, d('2026-01-01T12:12:30'))).toMatchObject({ overdue: true, ms: 750_000 });
  });
});

describe('reminder use cases', () => {
  function build(items: Reminder[] = []) {
    const repo = new InMemoryReminders(items);
    const clock = new FixedClock();
    return { repo, clock, ids: new SequenceIds() };
  }

  it('crea con la cuenta empezando ahora y recorta el nombre', async () => {
    const { repo, clock, ids } = build();
    const r = await new CreateReminderUseCase(repo, clock, ids).execute({ name: ' Vitamina D ', intervalMinutes: 480 });
    expect(r).toMatchObject({ name: 'Vitamina D', intervalMinutes: 480, anchor: clock.now() });
    expect(repo.items.length).toBe(1);
  });

  it('valida nombre, intervalo (entero, 1 min a 30 días) y nombres repetidos', async () => {
    const { repo, clock, ids } = build([at('x', 'Medicina', 60, '2026-01-01T10:00:00')]);
    const uc = new CreateReminderUseCase(repo, clock, ids);
    await expect(uc.execute({ name: ' ', intervalMinutes: 60 })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ name: 'A', intervalMinutes: 0 })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ name: 'A', intervalMinutes: 1.5 })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ name: 'A', intervalMinutes: 30 * 24 * 60 + 1 })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ name: 'medicina', intervalMinutes: 60 })).rejects.toBeInstanceOf(DomainError);
    expect(repo.items.length).toBe(1);
  });

  it('edita nombre e intervalo conservando la cuenta; permite conservar el propio nombre', async () => {
    const { repo } = build([at('1', 'Medicina', 60, '2026-01-01T10:00:00'), at('2', 'Vitamina', 60, '2026-01-01T10:00:00')]);
    const uc = new UpdateReminderUseCase(repo);
    const u = await uc.execute({ id: '1', name: 'Medicina', intervalMinutes: 90 });
    expect(u).toMatchObject({ intervalMinutes: 90, anchor: d('2026-01-01T10:00:00') });
    await expect(uc.execute({ id: '1', name: 'vitamina', intervalMinutes: 90 })).rejects.toBeInstanceOf(DomainError);
    await expect(uc.execute({ id: 'nope', name: 'X', intervalMinutes: 90 })).rejects.toBeInstanceOf(DomainError);
  });

  it('"Hecho" reinicia la cuenta desde ahora', async () => {
    const { repo, clock } = build([at('1', 'Medicina', 60, '2025-12-31T10:00:00')]);
    const u = await new MarkReminderDoneUseCase(repo, clock).execute('1');
    expect(u.anchor).toEqual(clock.now());
    expect(reminderStatus(u, clock.now())).toMatchObject({ overdue: false, ms: 3_600_000 });
    await expect(new MarkReminderDoneUseCase(repo, clock).execute('nope')).rejects.toBeInstanceOf(DomainError);
  });

  it('lista por vencimiento (el más atrasado primero) y elimina', async () => {
    const { repo } = build([
      at('late', 'B', 60, '2026-01-01T12:00:00'),
      at('overdue', 'A', 60, '2026-01-01T08:00:00'),
      at('mid', 'C', 30, '2026-01-01T12:00:00'),
    ]);
    expect((await new GetRemindersUseCase(repo).execute()).map((r) => r.id)).toEqual(['overdue', 'mid', 'late']);
    await new DeleteReminderUseCase(repo).execute('mid');
    expect(repo.items.map((r) => r.id)).not.toContain('mid');
  });
});
