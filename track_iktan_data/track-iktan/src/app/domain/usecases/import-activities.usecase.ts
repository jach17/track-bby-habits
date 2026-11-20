import { DomainError } from '../errors/domain-error';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { LogPastActivityUseCase } from './log-past-activity.usecase';

export interface ImportRowError {
  /** Posición 1-based dentro de "activities". */
  row: number;
  message: string;
}

export interface ImportResult {
  imported: number;
  duplicates: number;
  errors: ImportRowError[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;

/**
 * Importa actividades pasadas desde el texto de un JSON escrito a mano:
 *   { "activities": [ { "type": "Alimento", "option": "Pecho", "start": "2026-11-18T08:00" },
 *                     { "type": "Siesta", "start": "2026-11-18T13:00", "end": "2026-11-18T14:30" } ] }
 * (también se acepta el arreglo directo). Las filas válidas se importan; las
 * inválidas se reportan sin detener el resto. Re-importar el mismo archivo no duplica.
 */
export class ImportActivitiesUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly logPast: LogPastActivityUseCase,
  ) {}

  async execute(jsonText: string): Promise<ImportResult> {
    const rows = this.parseRows(jsonText);
    const types = await this.types.getAll();
    const seen = new Set((await this.entries.getAll()).map((e) => this.key(e.typeId, e.option, e.start, e.end)));
    const result: ImportResult = { imported: 0, duplicates: 0, errors: [] };

    for (const [i, raw] of rows.entries()) {
      const row = i + 1;
      try {
        const r = this.asRecord(raw);
        const typeName = this.str(r['type'], 'type');
        const type = types.find((t) => t.name.toLowerCase() === typeName.toLowerCase());
        if (!type) throw new DomainError(`La actividad "${typeName}" no existe.`);

        const option = r['option'] == null ? null : this.str(r['option'], 'option');
        let canonical = option;
        if (option !== null && type.options.length > 0) {
          canonical = type.options.find((o) => o.toLowerCase() === option.toLowerCase()) ?? option;
        }
        const start = this.date(r['start'], 'start');
        const end = r['end'] == null ? null : this.date(r['end'], 'end');

        const effectiveEnd = type.mode === 'instant' ? start : end;
        const effectiveOption = type.options.length > 0 ? canonical : null;
        const k = this.key(type.id, effectiveOption, start, effectiveEnd);
        if (seen.has(k)) {
          result.duplicates++;
          continue;
        }

        await this.logPast.execute({ typeId: type.id, option: canonical, start, end });
        seen.add(k);
        result.imported++;
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        result.errors.push({ row, message: err.message });
      }
    }
    return result;
  }

  private parseRows(text: string): unknown[] {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new DomainError('El archivo no es un JSON válido.');
    }
    const rows = Array.isArray(data) ? data : (data as { activities?: unknown } | null)?.activities;
    if (!Array.isArray(rows)) throw new DomainError('Se esperaba una lista "activities".');
    if (rows.length === 0) throw new DomainError('El archivo no contiene actividades.');
    return rows;
  }

  private asRecord(v: unknown): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new DomainError('La fila no es un objeto.');
    return v as Record<string, unknown>;
  }

  private str(v: unknown, field: string): string {
    if (typeof v !== 'string' || !v.trim()) throw new DomainError(`Falta el campo "${field}".`);
    return v.trim();
  }

  private date(v: unknown, field: string): Date {
    const s = this.str(v, field);
    if (!DATE_RE.test(s)) throw new DomainError(`"${field}" debe tener formato AAAA-MM-DDTHH:mm.`);
    const d = new Date(s.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) throw new DomainError(`"${field}" no es una fecha válida.`);
    return d;
  }

  private key(typeId: string, option: string | null, start: Date, end: Date | null): string {
    return `${typeId}|${option ?? ''}|${start.getTime()}|${end?.getTime() ?? ''}`;
  }
}
