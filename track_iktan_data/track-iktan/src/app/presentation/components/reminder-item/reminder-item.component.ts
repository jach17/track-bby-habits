import { Component, computed, inject, input, OnDestroy, OnInit, output } from '@angular/core';

import { Reminder } from '../../../domain/models/reminder.model';
import { reminderStatus } from '../../../domain/rules/reminder-status';
import { ClockTicker } from '../../state/clock-ticker.service';
import { formatClock, formatInterval } from '../../utils/format';

/** Fila de recordatorio con cuenta regresiva (o de atraso) en vivo. */
@Component({
  selector: 'app-reminder-item',
  templateUrl: 'reminder-item.component.html',
  styleUrls: ['reminder-item.component.scss'],
  standalone: false,
})
export class ReminderItemComponent implements OnInit, OnDestroy {
  private readonly ticker = inject(ClockTicker);

  readonly reminder = input.required<Reminder>();
  /** Muestra edición (tocar) y borrado (deslizar). */
  readonly manage = input(false);

  readonly done = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  readonly status = computed(() => reminderStatus(this.reminder(), this.ticker.now()));
  readonly statusText = computed(() => {
    const s = this.status();
    return s.overdue ? `está atrasado por ${formatClock(s.ms)}` : `faltan ${formatClock(s.ms)}`;
  });
  readonly intervalText = computed(() => formatInterval(this.reminder().intervalMinutes));

  ngOnInit(): void {
    this.ticker.acquire();
  }

  ngOnDestroy(): void {
    this.ticker.release();
  }
}
