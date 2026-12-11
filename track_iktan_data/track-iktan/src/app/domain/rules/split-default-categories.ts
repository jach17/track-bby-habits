import { ActivityEntry } from '../models/activity-entry.model';
import { ActivityType } from '../models/activity-type.model';

/** Ids de las categorías por defecto. */
export const DEFAULT_TYPE_IDS = {
  feeding: 'default-feeding',
  diaper: 'default-diaper',
  breast: 'default-breast',
  formula: 'default-formula',
  pee: 'default-pee',
  poop: 'default-poop',
  nap: 'default-nap',
} as const;

/** Versión del esquema de datos; v2 = Pecho/Fórmula y Pipí/Popó son categorías propias. */
export const CURRENT_SCHEMA_VERSION = 2;

interface SplitPart {
  option: string;
  id: string;
  name: string;
  icon: string;
}

const RULES: ReadonlyArray<{ sourceId: string; parts: readonly SplitPart[] }> = [
  {
    sourceId: DEFAULT_TYPE_IDS.feeding,
    parts: [
      { option: 'Pecho', id: DEFAULT_TYPE_IDS.breast, name: 'Pecho', icon: '🤱' },
      { option: 'Fórmula', id: DEFAULT_TYPE_IDS.formula, name: 'Fórmula', icon: '🍼' },
    ],
  },
  {
    sourceId: DEFAULT_TYPE_IDS.diaper,
    parts: [
      { option: 'Pipí', id: DEFAULT_TYPE_IDS.pee, name: 'Pipí', icon: '💧' },
      { option: 'Popó', id: DEFAULT_TYPE_IDS.poop, name: 'Popó', icon: '💩' },
    ],
  },
];

const lc = (s: string) => s.trim().toLowerCase();

export interface SplitResult {
  types: ActivityType[];
  entries: ActivityEntry[];
  changed: boolean;
}

/**
 * Convierte las opciones de Alimento (Pecho, Fórmula) y Pañal (Pipí, Popó) en categorías
 * independientes y reasigna sus registros. Función pura.
 * - Si ya existe una categoría con ese nombre, se reutiliza.
 * - Si la categoría original conserva otras opciones o registros (p. ej. "Pecho y fórmula"),
 *   se mantiene; si queda vacía, se elimina.
 */
export function splitDefaultCategories(types: readonly ActivityType[], entries: readonly ActivityEntry[]): SplitResult {
  let changed = false;
  let outEntries = [...entries];
  const outTypes: ActivityType[] = [];

  for (const t of types) {
    const rule = RULES.find((r) => r.sourceId === t.id);
    if (!rule) {
      outTypes.push(t);
      continue;
    }

    const taken: string[] = [];
    for (const part of rule.parts) {
      const option = t.options.find((o) => lc(o) === lc(part.option));
      if (!option) continue;

      const existing = types.find((x) => x.id !== t.id && lc(x.name) === lc(part.name));
      const target: ActivityType = existing ?? { id: part.id, name: part.name, icon: part.icon, mode: t.mode, options: [] };
      if (!existing) outTypes.push(target);

      outEntries = outEntries.map((e) =>
        e.typeId === t.id && e.option !== null && lc(e.option) === lc(option) ? { ...e, typeId: target.id, option: null } : e,
      );
      taken.push(option);
      changed = true;
    }

    if (taken.length === 0) {
      outTypes.push(t);
      continue;
    }
    const remaining = t.options.filter((o) => !taken.includes(o));
    if (remaining.length > 0 || outEntries.some((e) => e.typeId === t.id)) {
      outTypes.push({ ...t, options: remaining });
    }
  }
  return { types: outTypes, entries: outEntries, changed };
}

const PROTECTED_IDS: ReadonlySet<string> = new Set([
  DEFAULT_TYPE_IDS.breast,
  DEFAULT_TYPE_IDS.formula,
  DEFAULT_TYPE_IDS.pee,
  DEFAULT_TYPE_IDS.poop,
  DEFAULT_TYPE_IDS.nap,
]);

/** Las categorías por defecto no se pueden eliminar (sí editar). */
export function isProtectedType(id: string): boolean {
  return PROTECTED_IDS.has(id);
}
