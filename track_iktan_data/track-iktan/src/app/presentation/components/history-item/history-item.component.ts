import { Component, EventEmitter, Input, Output } from '@angular/core';

import { ActivityEntry } from '../../../domain/models/activity-entry.model';
import { ActivityType } from '../../../domain/models/activity-type.model';
import { formatDuration, formatTime, sameDay } from '../../utils/format';

@Component({
  selector: 'app-history-item',
  templateUrl: 'history-item.component.html',
  standalone: false,
})
export class HistoryItemComponent {
  @Input({ required: true }) entry!: ActivityEntry;
  @Input({ required: true }) type!: ActivityType;

  @Output() editTime = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();

  get title(): string {
    return this.entry.option ? `${this.type.name} · ${this.entry.option}` : this.type.name;
  }

  /** La fecha ya la da el encabezado del día; aquí solo horas. */
  get when(): string {
    const { start, end } = this.entry;
    if (this.type.mode === 'instant') return formatTime(start);
    if (!end) return `desde ${formatTime(start)}`;
    const next = sameDay(start, end) ? '' : ' (día siguiente)';
    return `${formatTime(start)} – ${formatTime(end)}${next}`;
  }

  get duration(): string | null {
    const { start, end } = this.entry;
    return this.type.mode === 'span' && end ? formatDuration(end.getTime() - start.getTime()) : null;
  }
}
