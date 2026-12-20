import { effect, inject, Injectable, untracked } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

import { DeviceTokenHolder } from '../../core/services/device-token.holder';
import { DeviceRemote } from '../../domain/repositories/space-remote.repository';
import { SessionStore } from './session.store';
import { SyncStore } from './sync.store';

type Platform = 'android' | 'ios' | 'web';

/**
 * Avisos push de Firebase: cuando otro dispositivo del espacio sube cambios, el servidor manda un mensaje
 * silencioso ({type: "sync"}) y esta app sincroniza al momento. Con la app cerrada no llega a JavaScript;
 * en ese caso se sincroniza al abrirla (como antes). Solo en Android/iOS.
 */
@Injectable({ providedIn: 'root' })
export class PushStore {
  private readonly session = inject(SessionStore);
  private readonly sync = inject(SyncStore);
  private readonly devices = inject(DeviceRemote);
  private readonly holder = inject(DeviceTokenHolder);
  private readonly platform = Capacitor.getPlatform() as Platform;
  private listening = false;

  constructor() {
    effect(() => {
      if (this.session.session()) untracked(() => void this.register());
    });
  }

  /** Al cerrar sesión: este dispositivo deja de recibir avisos de esa cuenta. */
  async unregister(): Promise<void> {
    const token = this.holder.token;
    if (!token) return;
    try {
      await this.devices.unregister(token, this.platform);
    } catch (err) {
      console.warn('[push] no se pudo dar de baja el dispositivo', err);
    }
  }

  private async register(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      if (!this.listening) {
        this.listening = true;
        await PushNotifications.addListener('registration', (t) => {
          this.holder.token = t.value;
          void this.upload();
        });
        await PushNotifications.addListener('registrationError', (e) => console.warn('[push] registro falló', e));
        await PushNotifications.addListener('pushNotificationReceived', (n) => {
          if (n.data?.['type'] === 'sync') void this.sync.syncNow();
        });
      }
      // Los mensajes solo de datos no muestran nada, así que no hace falta pedir permiso de notificaciones.
      if (this.holder.token) await this.upload();
      else await PushNotifications.register();
    } catch (err) {
      console.warn('[push] no disponible', err);
    }
  }

  /** El token se asocia a la cuenta con sesión (si cambia de cuenta, se reasigna). */
  private async upload(): Promise<void> {
    const token = this.holder.token;
    if (!token || !this.session.session()) return;
    try {
      await this.devices.register(token, this.platform);
    } catch (err) {
      console.warn('[push] no se pudo registrar el dispositivo', err);
    }
  }
}
