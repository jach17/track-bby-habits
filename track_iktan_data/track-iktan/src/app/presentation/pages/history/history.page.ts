import { Component, computed, inject, signal } from '@angular/core';

import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore, DayGroup } from '../../state/activities.store';
import { formatDayHeader } from '../../utils/format';

/** Pestaña "Historial": registros agrupados por día, con filtro por categoría. */
@Component({
  selector: 'app-history',
  templateUrl: 'history.page.html',
  styleUrls: ['history.page.scss'],
  standalone: false,
})
export class HistoryPage {
  readonly store = inject(ActivitiesStore);
  readonly dialogs = inject(ActivityDialogs);

  /** null = todas las categorías. */
  readonly selectedTypeId = signal<string | null>(null);

  readonly groups = computed<DayGroup[]>(() => {
    const id = this.selectedTypeId();
    const all = this.store.historyByDay();
    if (!id) return all;
    return all
      .map((g) => ({ ...g, rows: g.rows.filter((r) => r.type.id === id) }))
      .filter((g) => g.rows.length > 0);
  });

  readonly dayHeader = (d: Date) => formatDayHeader(d);

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite volver a elegir el mismo archivo
    if (file) await this.dialogs.importFile(file);
  }
}
