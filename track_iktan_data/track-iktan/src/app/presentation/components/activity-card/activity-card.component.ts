import { Component, EventEmitter, Input, Output } from '@angular/core';

import { ActivityEntry } from '../../../domain/models/activity-entry.model';
import { ActivityType } from '../../../domain/models/activity-type.model';
import { formatTime } from '../../utils/format';

/** Tarjeta de acción rápida de un tipo de actividad (presentacional, sin lógica de negocio). */
@Component({
  selector: 'app-activity-card',
  templateUrl: 'activity-card.component.html',
  styleUrls: ['activity-card.component.scss'],
  standalone: false,
})
export class ActivityCardComponent {
  @Input({ required: true }) type!: ActivityType;
  /** Registro en curso (solo para tipos span). */
  @Input() openEntry: ActivityEntry | null = null;

  /** Tipo instant: el usuario eligió una opción (o null si no tiene opciones). */
  @Output() log = new EventEmitter<string | null>();
  /** Tipo span: iniciar (con opción o null). */
  @Output() start = new EventEmitter<string | null>();
  /** Tipo span: finalizar. */
  @Output() finish = new EventEmitter<void>();

  startedAt(): string {
    return this.openEntry ? formatTime(this.openEntry.start) : '';
  }
}
