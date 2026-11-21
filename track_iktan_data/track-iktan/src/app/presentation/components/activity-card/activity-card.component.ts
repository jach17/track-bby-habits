import { Component, EventEmitter, HostBinding, Input, Output } from '@angular/core';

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
  /** Registro en curso (solo tipos con inicio y fin). */
  @Input() openEntry: ActivityEntry | null = null;
  /** Texto relativo del último registro, p. ej. "hace 2 h". */
  @Input() lastLabel: string | null = null;
  /** Registros completos de hoy en esta categoría. */
  @Input() todayCount = 0;

  /** Tipo instant: opción elegida (o null si no tiene opciones). */
  @Output() log = new EventEmitter<string | null>();
  /** Tipo span: iniciar (con opción o null). */
  @Output() start = new EventEmitter<string | null>();
  /** Tipo span: finalizar. */
  @Output() finish = new EventEmitter<void>();

  /** Acción de un solo toque (sin opciones): se muestra como mosaico compacto. */
  @HostBinding('class.compact') get compact(): boolean {
    return this.type.mode === 'instant' && this.type.options.length === 0;
  }

  startedAt(): string {
    return this.openEntry ? formatTime(this.openEntry.start) : '';
  }
}
