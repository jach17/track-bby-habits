import { Capacitor, registerPlugin } from '@capacitor/core';

import { ReminderScheduler } from '../../domain/services/reminder-scheduler';

interface RemindersPlugin {
  sync(): Promise<void>;
  requestPermission(): Promise<{ granted: boolean }>;
}

/** Plugin nativo definido en android/.../RemindersPlugin.java */
const Reminders = registerPlugin<RemindersPlugin>('Reminders');

export class CapacitorReminderScheduler extends ReminderScheduler {
  async sync(): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') return;
    try {
      await Reminders.sync();
    } catch (err) {
      console.debug('[reminders] no se pudo sincronizar', err);
    }
  }

  async requestPermission(): Promise<boolean> {
    if (Capacitor.getPlatform() !== 'android') return false;
    try {
      return (await Reminders.requestPermission()).granted;
    } catch {
      return false;
    }
  }
}
