import { ActivityMode } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';

/**
 * Regla compartida para actividades ya ocurridas: sin futuro, y las de inicio/fin
 * necesitan un fin posterior al inicio. Devuelve el fin efectivo (instant: = inicio).
 */
export function resolvePastTiming(mode: ActivityMode, start: Date, end: Date | null, now: Date): Date {
  if (Number.isNaN(start.getTime())) throw new DomainError('La hora de inicio no es válida.');
  if (start.getTime() > now.getTime()) throw new DomainError('La hora no puede estar en el futuro.');
  if (mode === 'instant') return start;

  if (!end || Number.isNaN(end.getTime())) throw new DomainError('Indica la hora de fin.');
  if (end.getTime() <= start.getTime()) throw new DomainError('El fin debe ser posterior al inicio.');
  if (end.getTime() > now.getTime()) throw new DomainError('La hora de fin no puede estar en el futuro.');
  return end;
}
