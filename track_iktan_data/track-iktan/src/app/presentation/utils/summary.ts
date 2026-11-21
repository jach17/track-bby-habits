import { ActivityType } from '../../domain/models/activity-type.model';
import type { HistoryRow } from '../state/activities.store';
import { sameDay } from './format';

export interface TypeSummary {
  type: ActivityType;
  /** Registros del día. */
  count: number;
  /** Suma de duraciones del día (solo tipos con inicio y fin). */
  totalMs: number;
  /** Inicio del registro más reciente de este tipo (de cualquier día), si existe. */
  last: Date | null;
}

/** Resumen por categoría para el día de `now`. Conserva el orden de `types`. */
export function summarizeDay(rows: readonly HistoryRow[], types: readonly ActivityType[], now: Date): TypeSummary[] {
  return types.map((type) => {
    let count = 0;
    let totalMs = 0;
    let last: Date | null = null;
    for (const { entry, type: t } of rows) {
      if (t.id !== type.id) continue;
      if (!last || entry.start > last) last = entry.start;
      if (!sameDay(entry.start, now)) continue;
      count++;
      if (type.mode === 'span' && entry.end) totalMs += entry.end.getTime() - entry.start.getTime();
    }
    return { type, count, totalMs, last };
  });
}
