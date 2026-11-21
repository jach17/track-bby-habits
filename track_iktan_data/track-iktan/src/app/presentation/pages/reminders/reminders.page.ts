import { Component, inject } from '@angular/core';

import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore } from '../../state/activities.store';

/** Pestaña "Recordatorios": gestión completa (crear, editar, eliminar, marcar hecho). */
@Component({
  selector: 'app-reminders',
  templateUrl: 'reminders.page.html',
  styleUrls: ['reminders.page.scss'],
  standalone: false,
})
export class RemindersPage {
  readonly store = inject(ActivitiesStore);
  readonly dialogs = inject(ActivityDialogs);
}
