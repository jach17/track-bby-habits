import { Reminder } from '../../domain/models/reminder.model';

/** Representación persistida (también la lee el código nativo del widget/alarmas). */
export interface ReminderDto {
  id: string;
  name: string;
  intervalMinutes: number;
  anchor: string;
}

export const ReminderMapper = {
  toDto(m: Reminder): ReminderDto {
    return { id: m.id, name: m.name, intervalMinutes: m.intervalMinutes, anchor: m.anchor.toISOString() };
  },
  toModel(d: ReminderDto): Reminder {
    return { id: d.id, name: d.name, intervalMinutes: d.intervalMinutes, anchor: new Date(d.anchor) };
  },
};
