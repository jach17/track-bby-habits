import { Capacitor, registerPlugin } from '@capacitor/core';

import { WidgetSync } from '../../domain/services/widget-sync';

interface QuickWidgetPlugin {
  refresh(): Promise<void>;
}

/** Plugin nativo definido en android/.../QuickWidgetPlugin.java */
const QuickWidget = registerPlugin<QuickWidgetPlugin>('QuickWidget');

export class CapacitorWidgetSync extends WidgetSync {
  async refresh(): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') return;
    try {
      await QuickWidget.refresh();
    } catch (err) {
      console.debug('[widget] no se pudo refrescar', err);
    }
  }
}
