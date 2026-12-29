import { Capacitor, registerPlugin } from '@capacitor/core';

import { ReminderScheduler } from '../../domain/services/reminder-scheduler';

interface RemindersPlugin {
  sync(): Promise<void>;
  requestPermission(): Promise<{ granted: boolean }>;
  getSound(): Promise<{ title: string }>;
  pickSound(): Promise<{ title: string }>;
}

/** Plugin nativo: android/.../RemindersPlugin.java · ios/App/App/NativePlugins.swift (solo `sync`) */
const Reminders = registerPlugin<RemindersPlugin>('Reminders');

export class CapacitorReminderScheduler extends ReminderScheduler {
  /** Android: alarmas + widget. iOS: solo redibuja el widget. */
  async sync(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await Reminders.sync();
    } catch (err) {
      console.debug('[reminders] no se pudo sincronizar', err);
    }
  }

  async soundName(): Promise<string | null> {
    if (Capacitor.getPlatform() !== 'android') return null;
    try {
      return (await Reminders.getSound()).title;
    } catch {
      return null;
    }
  }

  async pickSound(): Promise<string | null> {
    if (Capacitor.getPlatform() !== 'android') return null;
    try {
      return (await Reminders.pickSound()).title;
    } catch (err) {
      console.debug('[reminders] no se pudo elegir el sonido', err);
      return null;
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
