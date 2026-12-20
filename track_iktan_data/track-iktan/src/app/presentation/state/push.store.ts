import { effect, inject, Injectable, untracked } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

import { DeviceTokenHolder } from '../../core/services/device-token.holder';
import { DeviceRemote } from '../../domain/repositories/space-remote.repository';
import { SessionStore } from './session.store';
import { SyncStore } from './sync.store';

type Platform = 'android' | 'ios' | 'web';

/**
 * Avisos push de Firebase: cuando otro miembro del espacio registra algo o marca un recordatorio, o un
 * recordatorio vence, el servidor manda un mensaje de datos. El código nativo (TrackMessagingService)
 * muestra la notificación aunque la app esté cerrada; si está abierta, aquí se sincroniza al momento.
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
        // Con la app abierta: cualquier aviso del servidor (sync, actividad, recordatorios) implica cambios.
        // La notificación visible ya la mostró el código nativo (TrackMessagingService).
        await PushNotifications.addListener('pushNotificationReceived', (n) => {
          if (typeof n.data?.['type'] === 'string') void this.sync.syncNow();
        });
      }
      // Android 13+: sin este permiso no se ven las notificaciones de actividad compartida ni de recordatorios
      // (la sincronización funciona igual). Solo se pregunta una vez; si lo niegan, no se insiste.
      const perm = await PushNotifications.checkPermissions();
      if (perm.receive === 'prompt') await PushNotifications.requestPermissions();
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
