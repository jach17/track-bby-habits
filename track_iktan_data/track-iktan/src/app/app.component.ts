import { Component, effect, inject, OnDestroy, OnInit } from '@angular/core';
import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { ToastController } from '@ionic/angular/lazy';

import { ActivitiesStore } from './presentation/state/activities.store';
import { PushStore } from './presentation/state/push.store';
import { SyncStore } from './presentation/state/sync.store';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly store = inject(ActivitiesStore);
  private readonly sync = inject(SyncStore);
  // Se instancia al arrancar: registra el dispositivo para avisos push en cuanto hay sesión.
  private readonly push = inject(PushStore);
  private readonly toastCtrl = inject(ToastController);
  private resumeListener?: PluginListenerHandle;

  constructor() {
    // Los errores de cualquier pestaña se muestran en un mismo lugar.
    effect(() => {
      const message = this.store.error();
      if (message) void this.showError(message);
    });
  }

  ngOnInit(): void {
    // La sincronización arranca cuando los datos locales ya están migrados y sembrados.
    void this.store.init().then(() => this.sync.start());
    // El widget puede haber registrado actividades mientras la app estaba en segundo plano:
    // se muestran de inmediato y luego se sincronizan (también trae lo de otros dispositivos).
    void App.addListener('resume', () => {
      void this.store.reload().then(() => this.sync.syncNow());
    }).then((h) => (this.resumeListener = h));
  }

  ngOnDestroy(): void {
    void this.resumeListener?.remove();
  }

  private async showError(message: string): Promise<void> {
    this.store.clearError();
    const toast = await this.toastCtrl.create({ message, duration: 2500, color: 'danger', position: 'bottom' });
    await toast.present();
  }
}
