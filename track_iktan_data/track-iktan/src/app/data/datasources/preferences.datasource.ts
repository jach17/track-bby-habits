import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

/** Wrapper tipado sobre Capacitor Preferences (usa localStorage en web). */
@Injectable({ providedIn: 'root' })
export class PreferencesDatasource {
  async read<T>(key: string): Promise<T | null> {
    const { value } = await Preferences.get({ key });
    if (value === null) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      console.warn(`[Preferences] Valor corrupto en "${key}", se ignora.`);
      return null;
    }
  }

  write<T>(key: string, value: T): Promise<void> {
    return Preferences.set({ key, value: JSON.stringify(value) });
  }

  remove(key: string): Promise<void> {
    return Preferences.remove({ key });
  }
}
