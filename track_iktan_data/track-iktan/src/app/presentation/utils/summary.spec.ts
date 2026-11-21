import { ActivityEntry } from '../../domain/models/activity-entry.model';
import { FEEDING, NAP } from '../../testing/fakes';
import type { HistoryRow } from '../state/activities.store';
import { formatAgo, formatTotalDuration } from './format';
import { summarizeDay } from './summary';

const d = (s: string) => new Date(s);
const row = (type: typeof FEEDING, start: string, end?: string): HistoryRow => {
  const entry: ActivityEntry = { id: start, typeId: type.id, option: null, start: d(start), end: end ? d(end) : d(start) };
  return { entry, type };
};

describe('summarizeDay', () => {
  const now = d('2026-01-02T12:00:00');
  const rows = [
    row(FEEDING, '2026-01-02T08:00:00'),
    row(FEEDING, '2026-01-02T10:00:00'),
    row(FEEDING, '2026-01-01T22:00:00'),
    row(NAP, '2026-01-02T09:00:00', '2026-01-02T10:30:00'),
    row(NAP, '2026-01-02T11:00:00', '2026-01-02T11:45:00'),
  ];

  it('cuenta solo los registros de hoy y conserva el último de cualquier día', () => {
    const [feeding] = summarizeDay(rows, [FEEDING, NAP], now);
    expect(feeding.count).toBe(2);
    expect(feeding.last).toEqual(d('2026-01-02T10:00:00'));
  });

  it('suma las duraciones de las actividades con inicio y fin', () => {
    const [, nap] = summarizeDay(rows, [FEEDING, NAP], now);
    expect(nap.count).toBe(2);
    expect(nap.totalMs).toBe((90 + 45) * 60_000);
  });

  it('categorías sin registros quedan en 0 y sin último', () => {
    const [feeding] = summarizeDay([], [FEEDING], now);
    expect(feeding).toEqual({ type: FEEDING, count: 0, totalMs: 0, last: null });
  });
});

describe('formatters', () => {
  it('formatTotalDuration', () => {
    expect(formatTotalDuration(135 * 60_000)).toBe('2 h 15 min');
    expect(formatTotalDuration(45 * 60_000)).toBe('45 min');
  });

  it('formatAgo', () => {
    const now = d('2026-01-02T12:00:00');
    expect(formatAgo(d('2026-01-02T11:59:40'), now)).toBe('justo ahora');
    expect(formatAgo(d('2026-01-02T11:25:00'), now)).toBe('hace 35 min');
    expect(formatAgo(d('2026-01-02T09:50:00'), now)).toBe('hace 2 h 10 min');
    expect(formatAgo(d('2025-12-30T12:00:00'), now)).toBe('hace 3 d');
  });
});
