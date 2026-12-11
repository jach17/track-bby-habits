import { inject, Injectable } from '@angular/core';
import { AlertController, ModalController, ToastController } from '@ionic/angular/lazy';

import { Reminder } from '../../domain/models/reminder.model';
import { ActivityType } from '../../domain/models/activity-type.model';
import { ImportPlan, ImportResult } from '../../domain/usecases/import-activities.usecase';
import { EditCategoryComponent, EditCategoryResult } from '../pages/categories/edit-category.component';
import { NewActivityComponent, NewActivityResult } from '../pages/categories/new-activity.component';
import { ReminderFormComponent, ReminderFormResult } from '../pages/reminders/reminder-form.component';
import { PastActivityComponent, PastActivityResult } from '../pages/history/past-activity.component';
import { ActivitiesStore, HistoryRow } from '../state/activities.store';
import { toLocalInputValue } from '../utils/format';

/** Ventanas (hojas modales y alertas) reutilizadas por varias pestañas. */
@Injectable({ providedIn: 'root' })
export class ActivityDialogs {
  private readonly store = inject(ActivitiesStore);
  private readonly modalCtrl = inject(ModalController);
  private readonly alertCtrl = inject(AlertController);
  private readonly toastCtrl = inject(ToastController);

  private readonly sheet = { cssClass: 'sheet-modal', breakpoints: [0, 0.9, 1], initialBreakpoint: 0.9 };

  async openNewActivity(): Promise<void> {
    const modal = await this.modalCtrl.create({ component: NewActivityComponent, ...this.sheet });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<NewActivityResult>();
    if (role === 'confirm' && data) await this.store.createType(data);
  }

  async editCategory(type: ActivityType): Promise<void> {
    const modal = await this.modalCtrl.create({ component: EditCategoryComponent, componentProps: { type }, ...this.sheet });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<EditCategoryResult>();
    if (role === 'confirm' && data && (await this.store.updateType(data))) await this.toast('Categoría actualizada');
  }

  /** Crea (sin argumento) o edita un recordatorio. */
  async openReminderForm(reminder?: Reminder): Promise<void> {
    const modal = await this.modalCtrl.create({ component: ReminderFormComponent, componentProps: { reminder }, ...this.sheet });
    await modal.present();
    const { data, role } = await modal.onWillDismiss<ReminderFormResult>();
    if (role !== 'confirm' || !data) return;
    const ok = reminder ? await this.store.updateReminder({ id: reminder.id, ...data }) : await this.store.createReminder(data);
    if (ok) await this.toast(reminder ? 'Recordatorio actualizado' : 'Recordatorio creado');
  }

  /** Pide confirmación (con el número de registros que se perderían) y elimina la categoría. */
  async deleteCategory(type: ActivityType): Promise<void> {
    const count = this.store.entries().filter((e) => e.typeId === type.id).length;
    const detail = count === 0 ? 'No tiene registros.' : `También se eliminarán sus ${count} registro${count === 1 ? '' : 's'}.`;
    const alert = await this.alertCtrl.create({
      header: `¿Eliminar "${type.name}"?`,
      message: `${detail}\nEsta acción no se puede deshacer.`,
      cssClass: 'multiline-alert',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Eliminar', role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;
    if ((await this.store.deleteType(type.id)) !== null) await this.toast(`"${type.name}" eliminada`);
  }

  async exportCsv(): Promise<void> {
    const count = await this.store.exportHistory();
    if (count !== null) await this.toast(`Historial exportado (${count} registro${count === 1 ? '' : 's'})`);
  }

  private async toast(message: string): Promise<void> {
    const toast = await this.toastCtrl.create({ message, duration: 2200, position: 'bottom' });
    await toast.present();
  }

  async openPastActivity(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: PastActivityComponent,
      componentProps: { types: this.store.types() },
      ...this.sheet,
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
            void this.store.updateEntryTime(row.entry.id, new Date(value.start));
          },
        },
      ],
    });
    await alert.present();
  }

  async addOption(type: ActivityType): Promise<void> {
    const alert = await this.alertCtrl.create({
      header: `Nueva opción en ${type.name}`,
      inputs: [{ name: 'option', type: 'text', placeholder: 'Ej. Papilla', attributes: { maxlength: 40 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Agregar',
          handler: (value: { option: string }) => {
            void this.store.addOption(type.id, value.option ?? '');
          },
        },
      ],
    });
    await alert.present();
  }

  /** Flujo de importación: analizar → (confirmar si crea estructura) → guardar → resumen. */
  async importFile(file: File): Promise<void> {
    const plan = await this.store.previewImport(await file.text());
    if (!plan) return;

    const createsStructure = plan.newTypes.length > 0 || plan.addedOptions.length > 0;
    if (createsStructure && !(await this.confirmImport(plan))) return;

    const result = await this.store.applyImport(plan);
    if (result) await this.showImportResult(result);
  }

  private async confirmImport(plan: ImportPlan): Promise<boolean> {
    const lines: string[] = [];
    if (plan.newTypes.length > 0) {
      lines.push('Categorías nuevas:');
      for (const t of plan.newTypes) {
        const mode = t.mode === 'span' ? 'inicio y fin' : 'completada';
        const opts = t.options.length > 0 ? ` — ${t.options.join(', ')}` : '';
        lines.push(`• ${t.icon} ${t.name} (${mode})${opts}`);
      }
    }
    if (plan.addedOptions.length > 0) {
      lines.push('', 'Opciones nuevas en categorías existentes:');
      for (const a of plan.addedOptions) lines.push(`• ${a.typeName}: ${a.options.join(', ')}`);
    }
    lines.push('', `Registros a importar: ${plan.entries.length}`);
    if (plan.duplicates > 0) lines.push(`Duplicados omitidos: ${plan.duplicates}`);
    if (plan.errors.length > 0) lines.push(`Filas con error: ${plan.errors.length}`);

    const alert = await this.alertCtrl.create({
      header: 'Confirmar importación',
      message: lines.join('\n'),
      cssClass: 'multiline-alert',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Importar', role: 'confirm' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    return role === 'confirm';
  }

  private async showImportResult(result: ImportResult): Promise<void> {
    const lines = [`Importadas: ${result.imported}`];
    if (result.createdTypes.length > 0) lines.push(`Categorías creadas: ${result.createdTypes.join(', ')}`);
    if (result.addedOptions > 0) lines.push(`Opciones agregadas: ${result.addedOptions}`);
    lines.push(`Duplicadas omitidas: ${result.duplicates}`, `Con error: ${result.errors.length}`);
    lines.push(...result.errors.slice(0, 5).map((e) => `• Fila ${e.row}: ${e.message}`));
    if (result.errors.length > 5) lines.push(`… y ${result.errors.length - 5} más`);

    const alert = await this.alertCtrl.create({
      header: 'Importación',
      message: lines.join('\n'),
      cssClass: 'multiline-alert',
      buttons: ['OK'],
    });
    await alert.present();
  }
}
