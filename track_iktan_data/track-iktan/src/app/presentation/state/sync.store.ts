import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';

import { OfflineError } from '../../domain/errors/offline-error';
import { SyncUseCase } from '../../domain/usecases/sync.usecase';
import { ActivitiesStore } from './activities.store';
import { SessionStore } from './session.store';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

/** Espera tras un cambio local antes de subirlo (agrupa varios toques seguidos en una sola petición). */
const DEBOUNCE_MS = 1_500;
/** Mientras la app está abierta, trae cambios de otros dispositivos cada cierto tiempo. */
const POLL_MS = 2 * 60_000;

/**
 * Decide cuándo sincronizar y expone el estado a la UI. La lógica de sincronización vive en SyncUseCase.
 * Disparadores: sesión disponible, cambios locales (con espera), volver a primer plano y un sondeo periódico.
 * Nunca hay dos sincronizaciones a la vez: si se pide otra mientras corre una, se repite al terminar.
 */
@Injectable({ providedIn: 'root' })
export class SyncStore {
  private readonly syncUc = inject(SyncUseCase);
  private readonly session = inject(SessionStore);
  private readonly activities = inject(ActivitiesStore);

  readonly status = signal<SyncStatus>('idle');
  readonly lastSyncedAt = signal<Date | null>(null);

  /** Se activa cuando los datos locales ya están listos (migraciones y categorías por defecto aplicadas). */
  private readonly started = signal(false);
  private running: Promise<void> | null = null;
  private again = false;
  private debounce?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      if (this.started() && this.session.session()) untracked(() => void this.syncNow());
    });

    const changes = this.activities.localChanges$.subscribe(() => this.schedule());
    const poll = setInterval(() => void this.syncNow(), POLL_MS);
    inject(DestroyRef).onDestroy(() => {
      changes.unsubscribe();
      clearInterval(poll);
      clearTimeout(this.debounce);
    });
  }

  /** Llamar una vez, después de `ActivitiesStore.init()`. */
  start(): void {
    this.started.set(true);
  }

  /** Sincroniza en cuanto se pueda (o al terminar la sincronización en curso). */
  syncNow(): Promise<void> {
    clearTimeout(this.debounce);
    if (!this.started() || !this.session.session()) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => (this.running = null));
    return this.running;
  }

  /** Cambios locales que aún no llegan al servidor. */
  pendingChanges(): Promise<number> {
    return this.syncUc.pendingChanges();
  }

  private schedule(): void {
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), DEBOUNCE_MS);
  }

  private async loop(): Promise<void> {
    do {
      this.again = false;
      await this.once();
    } while (this.again && this.status() === 'idle');
  }

  private async once(): Promise<void> {
    const session = this.session.session();
    if (!session) return;
    this.status.set('syncing');
    try {
      const report = await this.syncUc.execute(session.userId);
      if (report.rejectedDetail.length > 0) console.warn('[sync] el servidor rechazó registros', report.rejectedDetail);
      // Los datos de otros dispositivos ya están guardados: recargar UI, widget y alarmas.
      if (report.localChanged) await this.activities.reload();
      this.lastSyncedAt.set(new Date());
      this.status.set('idle');
    } catch (err) {
      // Sin red no es un error para el usuario: se reintenta en el siguiente disparador.
      this.status.set(err instanceof OfflineError ? 'offline' : 'error');
      if (!(err instanceof OfflineError)) console.error('[sync] falló', err);
    }
  }
}
