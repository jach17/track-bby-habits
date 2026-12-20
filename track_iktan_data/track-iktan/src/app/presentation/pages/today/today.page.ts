import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AlertController } from '@ionic/angular/lazy';

import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore, HistoryRow } from '../../state/activities.store';
import { SessionStore } from '../../state/session.store';
import { PushStore } from '../../state/push.store';
import { SyncStore } from '../../state/sync.store';
import { formatAgo, formatTotalDuration, sameDay } from '../../utils/format';
import { summarizeDay, TypeSummary } from '../../utils/summary';

/** Pestaña "Hoy": resumen del día, acciones rápidas y registros de hoy. */
@Component({
  selector: 'app-today',
  templateUrl: 'today.page.html',
  styleUrls: ['today.page.scss'],
  standalone: false,
})
export class TodayPage implements OnInit, OnDestroy {
  readonly store = inject(ActivitiesStore);
  readonly dialogs = inject(ActivityDialogs);
  private readonly session = inject(SessionStore);
  readonly sync = inject(SyncStore);
  private readonly push = inject(PushStore);
  private readonly alerts = inject(AlertController);

  /** Se refresca cada 30 s para mantener los "hace X min" al día. */
  private readonly now = signal(new Date());
  private timer?: ReturnType<typeof setInterval>;

  readonly dateLabel = computed(() => {
    const text = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(this.now());
    return text.charAt(0).toUpperCase() + text.slice(1);
  });

  readonly syncIcon = computed(() => {
    switch (this.sync.status()) {
      case 'syncing':
        return 'sync-outline';
      case 'offline':
      case 'error':
        return 'cloud-offline-outline';
      default:
        return this.sync.lastSyncedAt() ? 'cloud-done-outline' : 'cloud-outline';
    }
  });

  readonly syncLabel = computed(() => {
    const status = this.sync.status();
    if (status === 'syncing') return 'Sincronizando…';
    if (status === 'offline') return 'Sin conexión: se sincronizará al volver la red';
    if (status === 'error') return 'No se pudo sincronizar. Toca para reintentar';
    const last = this.sync.lastSyncedAt();
    return last ? `Sincronizado ${formatAgo(last, this.now())}. Toca para sincronizar` : 'Sincronizar';
  });

  readonly summaries = computed(() => summarizeDay(this.store.history(), this.store.types(), this.now()));
  private readonly summaryById = computed(() => new Map(this.summaries().map((s) => [s.type.id, s])));

  readonly todayRows = computed<HistoryRow[]>(() =>
    this.store.history().filter((r) => sameDay(r.entry.start, this.now())),
  );

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(new Date()), 30_000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  async confirmLogout(): Promise<void> {
    const email = this.session.session()?.email ?? 'tu cuenta';
    // Último intento de subir lo pendiente antes de salir.
    await this.sync.syncNow();
    const pending = await this.sync.pendingChanges();
    const message =
      pending > 0
        ? `Hay ${pending} ${pending === 1 ? 'cambio' : 'cambios'} sin sincronizar (sin conexión). ` +
          `Se subirán cuando vuelvas a entrar con ${email}; si entras con otra cuenta, se perderán.`
        : `Saldrás de ${email}. Tus datos quedan respaldados en tu cuenta.`;
    const alert = await this.alerts.create({
      header: 'Cerrar sesión',
      message,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Cerrar sesión',
          role: 'destructive',
          // Este teléfono deja de recibir avisos de esta cuenta.
          handler: () => void this.push.unregister().finally(() => this.session.logout()),
        },
      ],
    });
    await alert.present();
  }

  /** La nota del resumen lleva a donde sí se registra. */
  scrollToActions(): void {
    document.getElementById('quick-actions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  tileValue(s: TypeSummary): string {
    return s.type.mode === 'span' ? (s.count > 0 ? formatTotalDuration(s.totalMs) : '0') : String(s.count);
  }

  tileCaption(s: TypeSummary): string {
    return s.type.mode === 'span' && s.count > 0 ? `${s.type.name} · ${s.count}` : s.type.name;
  }

  countOf(typeId: string): number {
    return this.summaryById().get(typeId)?.count ?? 0;
  }

  lastLabel(typeId: string): string | null {
    const last = this.summaryById().get(typeId)?.last;
    return last ? formatAgo(last, this.now()) : null;
  }
}
