import { Injectable } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

interface KeyValueStore {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
}

/**
 * iOS: plugin nativo (ios/App/App/NativePlugins.swift) con la misma interfaz que Preferences, pero que guarda
 * en el App Group para que el widget comparta los datos. En Android el widget ya lee lo de Preferences.
 */
const SharedStore = registerPlugin<KeyValueStore>('SharedStore');
const store: KeyValueStore = Capacitor.getPlatform() === 'ios' ? SharedStore : Preferences;

/** Wrapper tipado sobre Capacitor Preferences (usa localStorage en web). */
@Injectable({ providedIn: 'root' })
export class PreferencesDatasource {
  async read<T>(key: string): Promise<T | null> {
    const { value } = await store.get({ key });
    if (value === null) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      console.warn(`[Preferences] Valor corrupto en "${key}", se ignora.`);
      return null;
    }
  }

  write<T>(key: string, value: T): Promise<void> {
    return store.set({ key, value: JSON.stringify(value) });
  }

  remove(key: string): Promise<void> {
    return store.remove({ key });
  }
}
