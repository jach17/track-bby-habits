import { computed, inject, Injectable, signal } from '@angular/core';

import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { ActivityMode, ActivityType } from '../../domain/models/activity-type.model';
import { DomainError } from '../../domain/errors/domain-error';
import { CreateActivityTypeUseCase } from '../../domain/usecases/create-activity-type.usecase';
import { EndSpanActivityUseCase } from '../../domain/usecases/end-span-activity.usecase';
import { StartSpanActivityUseCase } from '../../domain/usecases/start-span-activity.usecase';
import { DeleteEntryUseCase } from '../../domain/usecases/delete-entry.usecase';
import { GetHistoryUseCase } from '../../domain/usecases/get-history.usecase';
import { InitializeActivityTypesUseCase } from '../../domain/usecases/initialize-activity-types.usecase';
import { LogInstantActivityUseCase } from '../../domain/usecases/log-instant-activity.usecase';
import { ImportActivitiesUseCase, ImportResult } from '../../domain/usecases/import-activities.usecase';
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
  private readonly initialize = inject(InitializeActivityTypesUseCase);
  private readonly logInstantUc = inject(LogInstantActivityUseCase);
  private readonly importUc = inject(ImportActivitiesUseCase);
  private readonly startSpanUc = inject(StartSpanActivityUseCase);
  private readonly endSpanUc = inject(EndSpanActivityUseCase);
  private readonly logPastUc = inject(LogPastActivityUseCase);
  private readonly createTypeUc = inject(CreateActivityTypeUseCase);
  private readonly getHistoryUc = inject(GetHistoryUseCase);
  private readonly updateTimeUc = inject(UpdateEntryTimeUseCase);
  private readonly deleteUc = inject(DeleteEntryUseCase);

  readonly types = signal<ActivityType[]>([]);
  readonly entries = signal<ActivityEntry[]>([]);
  readonly loading = signal(true);
  /** Último mensaje de error para mostrar al usuario; la UI lo limpia con clearError(). */
  readonly error = signal<string | null>(null);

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
      this.types.set(await this.initialize.execute());
      await this.refreshEntries();
    });
    this.loading.set(false);
  }

  logInstant(typeId: string, option: string | null): Promise<boolean> {
    return this.run(async () => {
      await this.logInstantUc.execute({ typeId, option });
      await this.refreshEntries();
    });
  }

  logPast(input: { typeId: string; option: string | null; start: Date; end: Date | null }): Promise<boolean> {
    return this.run(async () => {
      await this.logPastUc.execute(input);
      await this.refreshEntries();
    });
  }

  startSpan(typeId: string, option: string | null = null): Promise<boolean> {
    return this.run(async () => {
      await this.startSpanUc.execute({ typeId, option });
      await this.refreshEntries();
    });
  }

  endSpan(typeId: string): Promise<boolean> {
    return this.run(async () => {
      await this.endSpanUc.execute(typeId);
      await this.refreshEntries();
    });
  }

  /** Devuelve el resumen, o null si el archivo era inválido (el error queda en `error`). */
  async importActivities(jsonText: string): Promise<ImportResult | null> {
    let result: ImportResult | null = null;
    await this.run(async () => {
      result = await this.importUc.execute(jsonText);
      await this.refreshEntries();
    });
    return result;
  }

  createType(input: { name: string; mode: ActivityMode; icon: string; options: string[] }): Promise<boolean> {
    return this.run(async () => {
      const created = await this.createTypeUc.execute(input);
      this.types.update((list) => [...list, created]);
    });
  }

  updateEntryTime(id: string, start: Date): Promise<boolean> {
    return this.run(async () => {
      await this.updateTimeUc.execute({ id, start });
      await this.refreshEntries();
    });
  }

  deleteEntry(id: string): Promise<boolean> {
    return this.run(async () => {
      await this.deleteUc.execute(id);
      await this.refreshEntries();
    });
  }

  clearError(): void {
    this.error.set(null);
  }

  private async refreshEntries(): Promise<void> {
    this.entries.set(await this.getHistoryUc.execute());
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
