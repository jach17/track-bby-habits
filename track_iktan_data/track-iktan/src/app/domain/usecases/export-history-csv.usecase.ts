import { DomainError } from '../errors/domain-error';
import { toCsv } from '../rules/csv';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { FileExporter } from '../services/file-exporter';

const pad = (n: number) => String(n).padStart(2, '0');
const day = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const HEADER = ['Fecha', 'Inicio', 'Fin', 'Duración (min)', 'Categoría', 'Opción', 'Nota'];

/**
 * Exporta el historial completo a CSV (orden cronológico, hora local).
 * Excluye actividades aún en curso. Incluye BOM UTF-8 para que Excel respete acentos y emojis.
 */
export class ExportHistoryCsvUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly exporter: FileExporter,
    private readonly clock: Clock,
  ) {}

  /** Devuelve cuántos registros se exportaron. */
  async execute(): Promise<number> {
    const types = new Map((await this.types.getAll()).map((t) => [t.id, t]));
    const entries = (await this.entries.getAll())
      .filter((e) => e.end !== null && types.has(e.typeId))
      .sort((a, b) => a.start.getTime() - b.start.getTime());
    if (entries.length === 0) throw new DomainError('No hay registros para exportar.');

    const rows = entries.map((e) => {
      const type = types.get(e.typeId)!;
      const span = type.mode === 'span' && e.end !== null;
      const fin = span ? (day(e.end!) === day(e.start) ? time(e.end!) : `${day(e.end!)} ${time(e.end!)}`) : null;
      const minutes = span ? Math.round((e.end!.getTime() - e.start.getTime()) / 60_000) : null;
      return [day(e.start), time(e.start), fin, minutes, type.name, e.option, e.note ?? null];
    });

    await this.exporter.save({
      filename: `historial-${day(this.clock.now())}.csv`,
      mimeType: 'text/csv',
      content: '﻿' + toCsv([HEADER, ...rows]),
    });
    return entries.length;
  }
}
