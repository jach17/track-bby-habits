import { Component, computed, Input, OnDestroy, OnInit, signal } from '@angular/core';

import { formatDuration } from '../../utils/format';

/** Muestra el tiempo transcurrido desde `since`, actualizado cada segundo. */
@Component({
  selector: 'app-elapsed-timer',
  template: `{{ text() }}`,
  standalone: false,
})
export class ElapsedTimerComponent implements OnInit, OnDestroy {
  private readonly since = signal(new Date());
  private readonly now = signal(Date.now());
  private handle?: ReturnType<typeof setInterval>;

  @Input({ required: true }) set start(value: Date) {
    this.since.set(value);
  }

  readonly text = computed(() => formatDuration(this.now() - this.since().getTime()));

  ngOnInit(): void {
    this.handle = setInterval(() => this.now.set(Date.now()), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.handle);
  }
}
