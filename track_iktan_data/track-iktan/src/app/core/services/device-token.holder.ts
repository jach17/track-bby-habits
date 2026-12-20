import { Injectable } from '@angular/core';

/** Token FCM de este dispositivo (lo llena PushStore al registrarse; null en web o sin permiso). */
@Injectable({ providedIn: 'root' })
export class DeviceTokenHolder {
  token: string | null = null;
}
