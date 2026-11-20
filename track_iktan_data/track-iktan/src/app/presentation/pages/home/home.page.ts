import { Component, effect, inject, OnInit } from '@angular/core';
import { AlertController, ModalController, ToastController } from '@ionic/angular/lazy';

import { ActivitiesStore, HistoryRow } from '../../state/activities.store';
import { formatDayHeader, toLocalInputValue } from '../../utils/format';
import { PastActivityComponent, PastActivityResult } from '../past-activity/past-activity.component';
import { NewActivityComponent, NewActivityResult } from '../new-activity/new-activity.component';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage implements OnInit {
  readonly store = inject(ActivitiesStore);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  private readonly toastCtrl = inject(ToastController);

  constructor() {
    effect(() => {
      const message = this.store.error();
      if (message) void this.showError(message);
    });
  }

  readonly dayHeader = (d: Date) => formatDayHeader(d);

  ngOnInit(): void {
    void this.store.init();
  }

  async openNewActivity(): Promise<void> {
    const modal = await this.modalCtrl.create({ component: NewActivityComponent });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<NewActivityResult>();
    if (role === 'confirm' && data) await this.store.createType(data);
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite volver a elegir el mismo archivo
    if (!file) return;

    const result = await this.store.importActivities(await file.text());
    if (!result) return;

    const lines = [
      `Importadas: ${result.imported}`,
      `Duplicadas omitidas: ${result.duplicates}`,
      `Con error: ${result.errors.length}`,
      ...result.errors.slice(0, 5).map((e) => `• Fila ${e.row}: ${e.message}`),
    ];
    if (result.errors.length > 5) lines.push(`… y ${result.errors.length - 5} más`);

    const alert = await this.alertCtrl.create({
      header: 'Importación',
      message: lines.join('<br>'),
      buttons: ['OK'],
    });
    await alert.present();
  }

  async openPastActivity(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: PastActivityComponent,
      componentProps: { types: this.store.types() },
    });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<PastActivityResult>();
    if (role === 'confirm' && data) await this.store.logPast(data);
  }

  async editTime(row: HistoryRow): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: 'Editar hora',
      subHeader: `${row.type.name}${row.entry.option ? ' · ' + row.entry.option : ''}`,
      inputs: [{ name: 'start', type: 'datetime-local', value: toLocalInputValue(row.entry.start) }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (value: { start: string }) => {
            const start = new Date(value.start);
            void this.store.updateEntryTime(row.entry.id, start);
          },
        },
      ],
    });
    await alert.present();
  }

  private async showError(message: string): Promise<void> {
    this.store.clearError();
    const toast = await this.toastCtrl.create({ message, duration: 2500, color: 'danger', position: 'bottom' });
    await toast.present();
  }
}
