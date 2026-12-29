import { Capacitor, registerPlugin } from '@capacitor/core';

import { WidgetSync } from '../../domain/services/widget-sync';
import { ApiConfig } from '../http/api-config';
import { DeviceTokenHolder } from './device-token.holder';

interface QuickWidgetPlugin {
  /**
   * Redibuja el widget. La config del API le permite subir al servidor lo que se registra desde él;
   * el token push (solo iOS lo usa; Android lo pide a Firebase) evita que el servidor avise a este teléfono.
   */
  refresh(options: { baseUrl: string; appKey: string; deviceToken?: string }): Promise<void>;
}

/** Plugin nativo: android/.../QuickWidgetPlugin.java · ios/App/App/NativePlugins.swift */
const QuickWidget = registerPlugin<QuickWidgetPlugin>('QuickWidget');

export class CapacitorWidgetSync extends WidgetSync {
  constructor(
    private readonly api: ApiConfig,
    private readonly device: DeviceTokenHolder,
  ) {
    super();
  }

  async refresh(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      await QuickWidget.refresh({
        baseUrl: this.api.baseUrl,
        appKey: this.api.appKey,
        ...(this.device.token ? { deviceToken: this.device.token } : {}),
      });
    } catch (err) {
      console.debug('[widget] no se pudo refrescar', err);
    }
  }
}
