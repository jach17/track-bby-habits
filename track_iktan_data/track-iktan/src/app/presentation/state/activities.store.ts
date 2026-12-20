import { computed, inject, Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

import { Reminder } from '../../domain/models/reminder.model';
import { ReminderScheduler } from '../../domain/services/reminder-scheduler';
import {
  CreateReminderUseCase, DeleteReminderUseCase, GetRemindersUseCase, MarkReminderDoneUseCase, ReminderInput, UpdateReminderUseCase,
} from '../../domain/usecases/reminders.usecases';
import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { ActivityMode, ActivityType } from '../../domain/models/activity-type.model';
import { DomainError } from '../../domain/errors/domain-error';
import { WidgetSync } from '../../domain/services/widget-sync';
import { AddTypeOptionUseCase } from '../../domain/usecases/add-type-option.usecase';
import { CreateActivityTypeUseCase } from '../../domain/usecases/create-activity-type.usecase';
import { EndSpanActivityUseCase } from '../../domain/usecases/end-span-activity.usecase';
import { StartSpanActivityUseCase } from '../../domain/usecases/start-span-activity.usecase';
import { DeleteEntryUseCase } from '../../domain/usecases/delete-entry.usecase';
import { GetHistoryUseCase } from '../../domain/usecases/get-history.usecase';
import { InitializeActivityTypesUseCase } from '../../domain/usecases/initialize-activity-types.usecase';
import { MigrateCategoriesUseCase } from '../../domain/usecases/migrate-categories.usecase';
import { DeleteActivityTypeUseCase } from '../../domain/usecases/delete-activity-type.usecase';
import { ExportHistoryCsvUseCase } from '../../domain/usecases/export-history-csv.usecase';
import { UpdateActivityTypeInput, UpdateActivityTypeUseCase } from '../../domain/usecases/update-activity-type.usecase';
import { LogInstantActivityUseCase } from '../../domain/usecases/log-instant-activity.usecase';
import { ImportActivitiesUseCase, ImportPlan, ImportResult } from '../../domain/usecases/import-activities.usecase';
import { LogPastActivityUseCase } from '../../domain/usecases/log-past-activity.usecase';
import { UpdateEntryTimeUseCase } from '../../domain/usecases/update-entry-time.usecase';

export interface HistoryRow {
  entry: ActivityEntry;
  type: ActivityType;
}

/** Registros de un mismo día calendario (hora local), del más reciente al más antiguo. */
export interface DayGroup {
  /** AAAA-MM-DD en hora local. */
  key: string;
  date: Date;
  rows: HistoryRow[];
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Único punto de contacto de la UI con el dominio: orquesta casos de uso y
 * expone estado como signals. No contiene reglas de negocio.
 */
@Injectable({ providedIn: 'root' })
export class ActivitiesStore {
  private readonly widgetSync = inject(WidgetSync);
  private readonly scheduler = inject(ReminderScheduler);
  private readonly createReminderUc = inject(CreateReminderUseCase);
  private readonly updateReminderUc = inject(UpdateReminderUseCase);
  private readonly markDoneUc = inject(MarkReminderDoneUseCase);
  private readonly deleteReminderUc = inject(DeleteReminderUseCase);
  private readonly getRemindersUc = inject(GetRemindersUseCase);
  private readonly migrate = inject(MigrateCategoriesUseCase);
  private readonly initialize = inject(InitializeActivityTypesUseCase);
  private readonly logInstantUc = inject(LogInstantActivityUseCase);
  private readonly importUc = inject(ImportActivitiesUseCase);
  private readonly startSpanUc = inject(StartSpanActivityUseCase);
  private readonly endSpanUc = inject(EndSpanActivityUseCase);
  private readonly logPastUc = inject(LogPastActivityUseCase);
  private readonly deleteTypeUc = inject(DeleteActivityTypeUseCase);
  private readonly updateTypeUc = inject(UpdateActivityTypeUseCase);
  private readonly exportCsvUc = inject(ExportHistoryCsvUseCase);
  private readonly addOptionUc = inject(AddTypeOptionUseCase);
  private readonly createTypeUc = inject(CreateActivityTypeUseCase);
  private readonly getHistoryUc = inject(GetHistoryUseCase);
  private readonly updateTimeUc = inject(UpdateEntryTimeUseCase);
  private readonly deleteUc = inject(DeleteEntryUseCase);

  readonly types = signal<ActivityType[]>([]);
  readonly entries = signal<ActivityEntry[]>([]);
  /** Ordenados por vencimiento (los más urgentes o atrasados primero). */
  readonly reminders = signal<Reminder[]>([]);
  readonly loading = signal(true);
  /** Último mensaje de error para mostrar al usuario; la UI lo limpia con clearError(). */
  readonly error = signal<string | null>(null);

  private readonly localChangesSubject = new Subject<void>();
  /** Emite después de cada cambio de datos hecho desde la app (la sincronización lo escucha). */
  readonly localChanges$ = this.localChangesSubject.asObservable();

  /** typeId -> registro en curso (iniciado y aún sin finalizar). No aparece en el historial. */
  readonly openSpans = computed(() => {
    const map = new Map<string, ActivityEntry>();
    for (const e of this.entries()) if (e.end === null) map.set(e.typeId, e);
    return map;
  });

  /** Solo registros completos: una actividad se agrega al historial al finalizar. */
  readonly history = computed<HistoryRow[]>(() => {
    const byId = new Map(this.types().map((t) => [t.id, t]));
    return this.entries().flatMap((entry) => {
      if (entry.end === null) return [];
      const type = byId.get(entry.typeId);
      return type ? [{ entry, type }] : [];
    });
  });

  /** Historial agrupado por día de inicio; el orden ya viene de más reciente a más antiguo. */
  readonly historyByDay = computed<DayGroup[]>(() => {
    const groups: DayGroup[] = [];
    for (const row of this.history()) {
      const key = dayKey(row.entry.start);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.rows.push(row);
      else groups.push({ key, date: row.entry.start, rows: [row] });
    }
    return groups;
  });

  async init(): Promise<void> {
    this.loading.set(true);
    await this.run(async () => {
      await this.migrate.execute(); // datos de versiones anteriores
      this.types.set(await this.initialize.execute());
      await this.refreshEntries();
      await this.refreshReminders();
    });
    this.loading.set(false);
  }

  /**
   * Recarga desde el almacenamiento: el widget de pantalla escribe ahí con la app cerrada,
   * así que al volver a primer plano hay que releer.
   */
  reload(): Promise<boolean> {
    return this.run(async () => {
      this.types.set(await this.initialize.execute());
      await this.refreshEntries();
      await this.refreshReminders();
    });
  }

  logInstant(typeId: string, option: string | null): Promise<boolean> {
    return this.mutate(async () => {
      await this.logInstantUc.execute({ typeId, option });
      await this.refreshEntries();
    });
  }

  logPast(input: { typeId: string; option: string | null; start: Date; end: Date | null; note?: string | null }): Promise<boolean> {
    return this.mutate(async () => {
      await this.logPastUc.execute(input);
      await this.refreshEntries();
    });
  }

  startSpan(typeId: string, option: string | null = null): Promise<boolean> {
    return this.mutate(async () => {
      await this.startSpanUc.execute({ typeId, option });
      await this.refreshEntries();
    });
  }

  endSpan(typeId: string): Promise<boolean> {
    return this.mutate(async () => {
      await this.endSpanUc.execute(typeId);
      await this.refreshEntries();
    });
  }

  /** Analiza el archivo sin guardar nada. null si es inválido (el error queda en `error`). */
  async previewImport(text: string): Promise<ImportPlan | null> {
    let plan: ImportPlan | null = null;
    await this.run(async () => {
      plan = await this.importUc.plan(text);
    });
    return plan;
  }

  /** Guarda un plan ya confirmado y recarga categorías e historial. */
  async applyImport(plan: ImportPlan): Promise<ImportResult | null> {
    let result: ImportResult | null = null;
    await this.mutate(async () => {
      result = await this.importUc.apply(plan);
      this.types.set(await this.initialize.execute());
      await this.refreshEntries();
    });
    return result;
  }

  createType(input: { name: string; mode: ActivityMode; icon: string; options: string[] }): Promise<boolean> {
    return this.mutate(async () => {
      const created = await this.createTypeUc.execute(input);
      this.types.update((list) => [...list, created]);
      void this.widgetSync.refresh();
    });
  }

  addOption(typeId: string, option: string): Promise<boolean> {
    return this.mutate(async () => {
      const updated = await this.addOptionUc.execute({ typeId, option });
      this.types.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      void this.widgetSync.refresh();
    });
  }

  /** Edita una categoría; si se renombraron opciones, los registros cambian también. */
  updateType(input: UpdateActivityTypeInput): Promise<boolean> {
    return this.mutate(async () => {
      const updated = await this.updateTypeUc.execute(input);
      this.types.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
      await this.refreshEntries(); // también refresca el widget
    });
  }

  /** Elimina una categoría (no protegida) y sus registros. Devuelve cuántos registros se borraron, o null si falló. */
  async deleteType(typeId: string): Promise<number | null> {
    let removed: number | null = null;
    await this.mutate(async () => {
      removed = await this.deleteTypeUc.execute(typeId);
      this.types.update((list) => list.filter((t) => t.id !== typeId));
      await this.refreshEntries(); // también refresca el widget
    });
    return removed;
  }

  /** Exporta el historial a CSV. Devuelve cuántos registros salieron, o null si falló (error en `error`). */
  async exportHistory(): Promise<number | null> {
    let count: number | null = null;
    await this.run(async () => {
      count = await this.exportCsvUc.execute();
    });
    return count;
  }

  updateEntryTime(id: string, start: Date): Promise<boolean> {
    return this.mutate(async () => {
      await this.updateTimeUc.execute({ id, start });
      await this.refreshEntries();
    });
  }

  deleteEntry(id: string): Promise<boolean> {
    return this.mutate(async () => {
      await this.deleteUc.execute(id);
      await this.refreshEntries();
    });
  }

  createReminder(input: ReminderInput): Promise<boolean> {
    return this.mutate(async () => {
      await this.createReminderUc.execute(input);
      await this.refreshReminders();
      void this.scheduler.requestPermission(); // Android 13+: permiso para notificar
    });
  }

  updateReminder(input: ReminderInput & { id: string }): Promise<boolean> {
    return this.mutate(async () => {
      await this.updateReminderUc.execute(input);
      await this.refreshReminders();
    });
  }

  markReminderDone(id: string): Promise<boolean> {
    return this.mutate(async () => {
      await this.markDoneUc.execute(id);
      await this.refreshReminders();
    });
  }

  deleteReminder(id: string): Promise<boolean> {
    return this.mutate(async () => {
      await this.deleteReminderUc.execute(id);
      await this.refreshReminders();
    });
  }

  clearError(): void {
    this.error.set(null);
  }

  /** Recarga y reprograma notificaciones/widget (el widget también muestra los recordatorios). */
  private async refreshReminders(): Promise<void> {
    this.reminders.set(await this.getRemindersUc.execute());
    void this.scheduler.sync();
  }

  private async refreshEntries(): Promise<void> {
    this.entries.set(await this.getHistoryUc.execute());
    void this.widgetSync.refresh();
  }

  /** Como run(), pero si la operación tuvo éxito avisa que hay cambios locales por sincronizar. */
  private async mutate(op: () => Promise<void>): Promise<boolean> {
    const ok = await this.run(op);
    if (ok) this.localChangesSubject.next();
    return ok;
  }

  /** Ejecuta una operación; los errores de dominio se exponen como mensaje. */
  private async run(op: () => Promise<void>): Promise<boolean> {
    try {
      await op();
      return true;
    } catch (err) {
      if (err instanceof DomainError) {
        this.error.set(err.message);
      } else {
        console.error(err);
        this.error.set('Ocurrió un error inesperado.');
      }
      return false;
    }
  }
}
