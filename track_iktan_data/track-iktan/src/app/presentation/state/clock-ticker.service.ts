import { Injectable, signal } from '@angular/core';

/**
 * Reloj de 1 s compartido para los contadores en vivo. Solo corre mientras
 * haya al menos un componente que lo use (acquire/release).
 */
@Injectable({ providedIn: 'root' })
export class ClockTicker {
  readonly now = signal(new Date());
  private users = 0;
  private handle?: ReturnType<typeof setInterval>;

  acquire(): void {
    if (this.users++ > 0) return;
    this.now.set(new Date());
    this.handle = setInterval(() => this.now.set(new Date()), 1000);
  }

  release(): void {
    if (--this.users > 0) return;
    this.users = 0;
    clearInterval(this.handle);
  }
}
