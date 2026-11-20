import { Component, EventEmitter, Input, Output } from '@angular/core';

import { ActivityEntry } from '../../../domain/models/activity-entry.model';
import { ActivityType } from '../../../domain/models/activity-type.model';
import { formatDay, formatDuration, formatTime } from '../../utils/format';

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

  get when(): string {
    const { start, end } = this.entry;
    const day = formatDay(start);
    if (this.type.mode === 'instant') return `${day}, ${formatTime(start)}`;
    return end ? `${day}, ${formatTime(start)} – ${formatTime(end)}` : `${day}, desde ${formatTime(start)}`;
  }

  get duration(): string | null {
    const { start, end } = this.entry;
    return this.type.mode === 'span' && end ? formatDuration(end.getTime() - start.getTime()) : null;
  }

  get inProgress(): boolean {
    return this.type.mode === 'span' && this.entry.end === null;
  }
}
