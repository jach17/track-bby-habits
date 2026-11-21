import { Component, inject, Input, OnInit } from '@angular/core';
import { ModalController } from '@ionic/angular/lazy';

import { Reminder } from '../../../domain/models/reminder.model';

export interface ReminderFormResult {
  name: string;
  intervalMinutes: number;
}

/** Hoja modal para crear o editar un recordatorio (nombre + cada cuánto). */
@Component({
  selector: 'app-reminder-form',
  templateUrl: 'reminder-form.component.html',
  standalone: false,
})
export class ReminderFormComponent implements OnInit {
  private readonly modal = inject(ModalController);

  /** Si viene, se edita; si no, se crea. */
  @Input() reminder?: Reminder;

  name = '';
  hours: number | null = 3;
  minutes: number | null = 0;

  ngOnInit(): void {
    if (!this.reminder) return;
    this.name = this.reminder.name;
    this.hours = Math.floor(this.reminder.intervalMinutes / 60);
    this.minutes = this.reminder.intervalMinutes % 60;
  }

  get title(): string {
    return this.reminder ? 'Editar recordatorio' : 'Nuevo recordatorio';
  }

  get intervalMinutes(): number {
    return Math.round((Number(this.hours) || 0) * 60 + (Number(this.minutes) || 0));
  }

  get canSave(): boolean {
    return this.name.trim().length > 0 && this.intervalMinutes >= 1;
  }

  cancel(): void {
    void this.modal.dismiss(null, 'cancel');
  }

  save(): void {
    if (!this.canSave) return;
    const result: ReminderFormResult = { name: this.name, intervalMinutes: this.intervalMinutes };
    void this.modal.dismiss(result, 'confirm');
  }
}
