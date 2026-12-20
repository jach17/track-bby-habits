import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityMode, ActivityType } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';
import { parseCsv } from '../rules/csv';
import { resolvePastTiming } from '../rules/past-timing';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface ImportRowError {
  /** JSON: posición 1-based dentro de "activities". CSV: número de línea del archivo (el encabezado es la 1). */
  row: number;
  message: string;
}

export interface AddedOptions {
  typeName: string;
  options: string[];
}

/** Resultado de analizar el archivo: nada se ha guardado todavía. */
export interface ImportPlan {
  /** Categorías que no existían y se crearán (con las opciones descubiertas). */
  newTypes: ActivityType[];
  /** Categorías existentes que ganan opciones (definición final). */
  updatedTypes: ActivityType[];
  addedOptions: AddedOptions[];
  entries: ActivityEntry[];
  duplicates: number;
  errors: ImportRowError[];
}

export interface ImportResult {
  imported: number;
  duplicates: number;
  errors: ImportRowError[];
  createdTypes: string[];
  addedOptions: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/;
const CSV_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CSV_TIME_RE = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;
const CSV_DATETIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2}(?::\d{2})?)$/;

/** Columnas del CSV que genera ExportHistoryCsvUseCase ("Duración (min)" se ignora: se deriva de inicio y fin). */
const CSV_COLUMNS = { fecha: 'Fecha', inicio: 'Inicio', fin: 'Fin', categoria: 'Categoría', opcion: 'Opción', nota: 'Nota' } as const;
type CsvColumn = keyof typeof CSV_COLUMNS;
const REQUIRED_CSV_COLUMNS: CsvColumn[] = ['fecha', 'inicio', 'categoria'];
/** Marca una fila CSV que no se pudo interpretar; se reporta como error de esa fila. */
const CSV_ROW_ERROR = '__csvError';
const DEFAULT_ICON = '⭐';

interface Working {
  type: ActivityType;
  isNew: boolean;
  hadOptions: boolean;
  added: string[];
}

/**
 * Importa actividades desde un CSV exportado por la app (Fecha, Inicio, Fin, Duración, Categoría, Opción, Nota)
 * o desde el texto de un JSON escrito a mano:
 *   {
 *     "types": [ { "name": "Medicamento", "icon": "💊", "mode": "instant", "options": ["Cedax"] } ],   // opcional
 *     "activities": [
 *       { "type": "Alimento", "option": "Pecho", "start": "2026-11-18T07:30", "note": "opcional" },
 *       { "type": "Siesta", "start": "2026-11-18T13:00", "end": "2026-11-18T14:30" }
 *     ]
 *   }
 * (también se acepta el arreglo directo de actividades).
 *
 * - Categorías desconocidas se crean (modo "span" si alguna fila trae `end`, si no "instant").
 * - Opciones desconocidas se agregan a su categoría.
 * - Las filas inválidas se reportan sin detener el resto; no crean categorías ni opciones.
 * - Re-importar el mismo archivo no duplica registros (se compara al minuto, que es la precisión del CSV).
 *   Filas idénticas dentro del archivo se respetan: se importan tantas como falten respecto a lo ya guardado.
 * Se hace en dos pasos (`plan` y `apply`) para poder confirmar antes de guardar.
 */
export class ImportActivitiesUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(text: string): Promise<ImportResult> {
    return this.apply(await this.plan(text));
  }

  async plan(text: string): Promise<ImportPlan> {
    const { declared, rows, firstRow } = this.parse(text);
    const now = this.clock.now();

    const working = new Map<string, Working>();
    for (const t of await this.types.getAll()) {
      working.set(this.lc(t.name), { type: t, isNew: false, hadOptions: t.options.length > 0, added: [] });
    }

    // Tipos que, según el archivo, tienen inicio y fin.
    const spanNames = new Set<string>();
    for (const raw of rows) {
      const r = raw as Record<string, unknown> | null;
      if (r && typeof r === 'object' && typeof r['type'] === 'string' && r['end'] != null) {
        spanNames.add(this.lc(r['type']));
      }
    }

    const createType = (name: string, mode: ActivityMode, icon = DEFAULT_ICON): Working => {
      const w: Working = {
        type: { id: this.ids.next(), name, icon, mode, options: [] },
        isNew: true,
        hadOptions: false,
        added: [],
      };
      working.set(this.lc(name), w);
      return w;
    };

    // Sección opcional "types".
    for (const [i, d] of declared.entries()) {
      const rec = this.asRecord(d, `types[${i + 1}]`);
      const name = this.str(rec['name'], 'name');
      const mode = rec['mode'] == null ? (spanNames.has(this.lc(name)) ? 'span' : 'instant') : this.mode(rec['mode']);
      const icon = rec['icon'] == null ? DEFAULT_ICON : this.str(rec['icon'], 'icon');
      const options = rec['options'] == null ? [] : this.strList(rec['options'], 'options');

      const w = working.get(this.lc(name)) ?? createType(name, mode, icon);
      for (const option of options) this.addOption(w, option);
    }

    const planned: ActivityEntry[] = [];
    const errors: ImportRowError[] = [];
    let duplicates = 0;
    // Cuántos registros ya guardados tiene cada clave: cada fila igual del archivo "consume" uno.
    const existingCount = new Map<string, number>();
    for (const e of await this.entries.getAll()) {
      const k = this.key(e.typeId, e.option, e.start, e.end);
      existingCount.set(k, (existingCount.get(k) ?? 0) + 1);
    }

    for (const [i, raw] of rows.entries()) {
      const row = i + firstRow;
      try {
        const r = this.asRecord(raw, 'La fila');
        if (typeof r[CSV_ROW_ERROR] === 'string') throw new DomainError(r[CSV_ROW_ERROR]);
        const typeName = this.str(r['type'], 'type');
        const optionRaw = r['option'] == null ? null : this.str(r['option'], 'option');
        const start = this.date(r['start'], 'start');
        const end = r['end'] == null ? null : this.date(r['end'], 'end');
        const note = this.note(r['note']);

        let found = working.get(this.lc(typeName));
        let optionEff = optionRaw;

        // Compatibilidad con el formato anterior: {"type":"Alimento","option":"Pecho"} apunta a la
        // categoría "Pecho" cuando esa categoría existe y la indicada no tiene esa opción.
        if (optionRaw) {
          const byOption = working.get(this.lc(optionRaw));
          const foundHasOption = !!found && found.type.options.some((o) => this.lc(o) === this.lc(optionRaw));
          if (byOption && byOption !== found && !foundHasOption && byOption.type.options.length === 0) {
            found = byOption;
            optionEff = null;
          }
        }

        const mode: ActivityMode = found ? found.type.mode : spanNames.has(this.lc(typeName)) ? 'span' : 'instant';
        const finish = resolvePastTiming(mode, start, end, now);
        if (found && found.hadOptions && !optionEff) throw new DomainError('Falta el campo "option".');

        // Fila válida: ahora sí se puede crear la categoría / opción.
        const w = found ?? createType(typeName, mode);
        const option = optionEff ? this.addOption(w, optionEff) : null;

        const k = this.key(w.type.id, option, start, finish);
        const remaining = existingCount.get(k) ?? 0;
        if (remaining > 0) {
          existingCount.set(k, remaining - 1);
          duplicates++;
          continue;
        }
        planned.push({ id: this.ids.next(), typeId: w.type.id, option, start, end: finish, ...(note ? { note } : {}) });
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        errors.push({ row, message: err.message });
      }
    }

    const all = [...working.values()];
    return {
      newTypes: all.filter((w) => w.isNew).map((w) => w.type),
      updatedTypes: all.filter((w) => !w.isNew && w.added.length > 0).map((w) => w.type),
      addedOptions: all.filter((w) => !w.isNew && w.added.length > 0).map((w) => ({ typeName: w.type.name, options: w.added })),
      entries: planned,
      duplicates,
      errors,
    };
  }

  async apply(plan: ImportPlan): Promise<ImportResult> {
    for (const t of plan.newTypes) await this.types.add(t);
    for (const t of plan.updatedTypes) await this.types.update(t);
    for (const e of plan.entries) await this.entries.add(e);
    return {
      imported: plan.entries.length,
      duplicates: plan.duplicates,
      errors: plan.errors,
      createdTypes: plan.newTypes.map((t) => t.name),
      addedOptions: plan.addedOptions.reduce((n, a) => n + a.options.length, 0),
    };
  }

  // ---- helpers ----

  private addOption(w: Working, option: string): string {
    const found = w.type.options.find((o) => this.lc(o) === this.lc(option));
    if (found) return found;
    w.type = { ...w.type, options: [...w.type.options, option] };
    if (!w.isNew) w.added.push(option);
    return option;
  }

  private parse(text: string): { declared: unknown[]; rows: unknown[]; firstRow: number } {
    const clean = text.replace(/^\uFEFF/, '').trim();
    if (!clean) throw new DomainError('El archivo está vacío.');
    if (clean.startsWith('{') || clean.startsWith('[')) return { ...this.parseJson(clean), firstRow: 1 };
    return { declared: [], rows: this.parseCsvRows(clean), firstRow: 2 };
  }

  /** Convierte cada línea del CSV al mismo formato de fila que el JSON ({type, option, start, end, note}). */
  private parseCsvRows(text: string): unknown[] {
    const [header, ...lines] = parseCsv(text);
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const index = new Map<CsvColumn, number>();
    for (const col of Object.keys(CSV_COLUMNS) as CsvColumn[]) {
      const at = (header ?? []).findIndex((h) => norm(h) === col);
      if (at >= 0) index.set(col, at);
    }
    const missing = REQUIRED_CSV_COLUMNS.filter((c) => !index.has(c));
    if (missing.length > 0) {
      throw new DomainError(
        `El archivo no es un JSON ni un CSV de historial válido (faltan columnas: ${missing.map((c) => CSV_COLUMNS[c]).join(', ')}).`,
      );
    }
    if (lines.length === 0) throw new DomainError('El archivo no contiene actividades.');

    return lines.map((cells) => {
      const get = (c: CsvColumn) => {
        const at = index.get(c);
        const v = at === undefined ? '' : (cells[at] ?? '').trim();
        return v === '' ? null : v;
      };
      try {
        const day = get('fecha');
        const type = get('categoria');
        if (!type) throw new DomainError('Falta la Categoría.');
        if (!day || !CSV_DAY_RE.test(day)) throw new DomainError('La Fecha debe tener formato AAAA-MM-DD.');
        const fin = get('fin');
        return {
          type,
          option: get('opcion'),
          start: this.csvDateTime(day, get('inicio'), 'Inicio'),
          end: fin === null ? null : this.csvDateTime(day, fin, 'Fin'),
          note: get('nota'),
        };
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
        return { [CSV_ROW_ERROR]: err.message };
      }
    });
  }

  /** "HH:mm" se toma del día de "Fecha"; "Fin" puede traer su propia fecha ("AAAA-MM-DD HH:mm") si termina otro día. */
  private csvDateTime(day: string, value: string | null, field: string): string {
    if (value === null) throw new DomainError(`Falta la hora de ${field}.`);
    const full = CSV_DATETIME_RE.exec(value);
    if (full) return `${full[1]}T${this.pad(full[2])}`;
    if (CSV_TIME_RE.test(value)) return `${day}T${this.pad(value)}`;
    throw new DomainError(`${field} debe tener formato HH:mm o AAAA-MM-DD HH:mm.`);
  }

  /** "9:05" -> "09:05" (conserva segundos si los hay). */
  private pad(time: string): string {
    return /^\d:/.test(time) ? `0${time}` : time;
  }

  private parseJson(text: string): { declared: unknown[]; rows: unknown[] } {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new DomainError('El archivo no es un JSON válido.');
    }
    const obj = Array.isArray(data) ? null : (data as { types?: unknown; activities?: unknown } | null);
    const rows = Array.isArray(data) ? data : obj?.activities;
    if (!Array.isArray(rows)) throw new DomainError('Se esperaba una lista "activities".');
    if (rows.length === 0) throw new DomainError('El archivo no contiene actividades.');
    const declared = obj?.types;
    if (declared != null && !Array.isArray(declared)) throw new DomainError('"types" debe ser una lista.');
    return { declared: (declared as unknown[] | undefined) ?? [], rows };
  }

  private lc(s: string): string {
    return s.trim().toLowerCase();
  }

  private asRecord(v: unknown, what: string): Record<string, unknown> {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new DomainError(`${what} no es un objeto.`);
    return v as Record<string, unknown>;
  }

  private str(v: unknown, field: string): string {
    if (typeof v !== 'string' || !v.trim()) throw new DomainError(`Falta el campo "${field}".`);
    return v.trim();
  }

  private strList(v: unknown, field: string): string[] {
    if (!Array.isArray(v)) throw new DomainError(`"${field}" debe ser una lista de textos.`);
    return v.map((x) => this.str(x, field));
  }

  private mode(v: unknown): ActivityMode {
    if (v === 'instant' || v === 'span') return v;
    throw new DomainError('"mode" debe ser "instant" o "span".');
  }

  private note(v: unknown): string | undefined {
    if (v == null) return undefined;
    if (typeof v !== 'string') throw new DomainError('"note" debe ser texto.');
    return v.trim() || undefined;
  }

  private date(v: unknown, field: string): Date {
    const s = this.str(v, field);
    if (!DATE_RE.test(s)) throw new DomainError(`"${field}" debe tener formato AAAA-MM-DDTHH:mm.`);
    const d = new Date(s.replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) throw new DomainError(`"${field}" no es una fecha válida.`);
    return d;
  }

  /** Clave de duplicado al minuto: el CSV no guarda segundos, los registros tomados en vivo sí. */
  private key(typeId: string, option: string | null, start: Date, end: Date | null): string {
    const min = (d: Date) => Math.floor(d.getTime() / 60_000);
    return `${typeId}|${option ?? ''}|${min(start)}|${end ? min(end) : ''}`;
  }
}
