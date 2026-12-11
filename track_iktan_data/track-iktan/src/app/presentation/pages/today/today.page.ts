import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { AlertController } from '@ionic/angular/lazy';

import { ActivityDialogs } from '../../services/activity-dialogs.service';
import { ActivitiesStore, HistoryRow } from '../../state/activities.store';
import { SessionStore } from '../../state/session.store';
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
  private readonly alerts = inject(AlertController);

  /** Se refresca cada 30 s para mantener los "hace X min" al día. */
  private readonly now = signal(new Date());
  private timer?: ReturnType<typeof setInterval>;

  readonly dateLabel = computed(() => {
    const text = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' }).format(this.now());
    return text.charAt(0).toUpperCase() + text.slice(1);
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
    const alert = await this.alerts.create({
      header: 'Cerrar sesión',
      message: `Saldrás de ${this.session.session()?.email ?? 'tu cuenta'}. Tus registros se quedan en este dispositivo.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Cerrar sesión', role: 'destructive', handler: () => void this.session.logout() },
      ],
    });
    await alert.present();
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
