import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityMode, ActivityType } from '../models/activity-type.model';
import { DomainError } from '../errors/domain-error';
import { resolvePastTiming } from '../rules/past-timing';
import { ActivityEntryRepository } from '../repositories/activity-entry.repository';
import { ActivityTypeRepository } from '../repositories/activity-type.repository';
import { Clock } from '../services/clock';
import { IdGenerator } from '../services/id-generator';

export interface ImportRowError {
  /** Posición 1-based dentro de "activities". */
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
const DEFAULT_ICON = '⭐';

interface Working {
  type: ActivityType;
  isNew: boolean;
  hadOptions: boolean;
  added: string[];
}

/**
 * Importa actividades desde el texto de un JSON escrito a mano:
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
 * - Re-importar el mismo archivo no duplica registros.
 * Se hace en dos pasos (`plan` y `apply`) para poder confirmar antes de guardar.
 */
export class ImportActivitiesUseCase {
  constructor(
    private readonly types: ActivityTypeRepository,
    private readonly entries: ActivityEntryRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(jsonText: string): Promise<ImportResult> {
    return this.apply(await this.plan(jsonText));
  }

  async plan(jsonText: string): Promise<ImportPlan> {
    const { declared, rows } = this.parse(jsonText);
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
    const seen = new Set<string>();
    const existing = await this.entries.getAll();
    for (const e of existing) seen.add(this.key(e.typeId, e.option, e.start, e.end));

    for (const [i, raw] of rows.entries()) {
      const row = i + 1;
      try {
        const r = this.asRecord(raw, 'La fila');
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
        if (seen.has(k)) {
          duplicates++;
          continue;
        }
        seen.add(k);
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

  private parse(text: string): { declared: unknown[]; rows: unknown[] } {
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

  private key(typeId: string, option: string | null, start: Date, end: Date | null): string {
    return `${typeId}|${option ?? ''}|${start.getTime()}|${end?.getTime() ?? ''}`;
  }
}
