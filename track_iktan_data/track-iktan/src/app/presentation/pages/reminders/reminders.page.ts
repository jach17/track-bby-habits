import { Component, inject, OnInit, signal } from '@angular/core';

import { ReminderScheduler } from '../../../domain/services/reminder-scheduler';
import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore } from '../../state/activities.store';

/** Pestaña "Recordatorios": gestión completa (crear, editar, eliminar, marcar hecho). */
@Component({
  selector: 'app-reminders',
  templateUrl: 'reminders.page.html',
  styleUrls: ['reminders.page.scss'],
  standalone: false,
})
export class RemindersPage implements OnInit {
  readonly store = inject(ActivitiesStore);
  readonly dialogs = inject(ActivityDialogs);
  private readonly scheduler = inject(ReminderScheduler);

  /** Sonido al vencer un recordatorio (preferencia de este teléfono); null donde no se puede elegir. */
  readonly sound = signal<string | null>(null);

  ngOnInit(): void {
    void this.scheduler.soundName().then((name) => this.sound.set(name));
  }

  async pickSound(): Promise<void> {
    const name = await this.scheduler.pickSound();
    if (name !== null) this.sound.set(name);
  }
}
