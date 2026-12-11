import { Component, inject } from '@angular/core';

import { ActivityType } from '../../../domain/models/activity-type.model';
import { isProtectedType } from '../../../domain/rules/split-default-categories';
import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore } from '../../state/activities.store';

/** Pestaña "Categorías": tipos de actividad disponibles y alta de nuevos. */
@Component({
  selector: 'app-categories',
  templateUrl: 'categories.page.html',
  styleUrls: ['categories.page.scss'],
  standalone: false,
})
export class CategoriesPage {
  readonly store = inject(ActivitiesStore);
  readonly dialogs = inject(ActivityDialogs);

  readonly isProtected = isProtectedType;

  modeLabel(type: ActivityType): string {
    return type.mode === 'span' ? 'Con inicio y fin' : 'Completada';
  }
}
