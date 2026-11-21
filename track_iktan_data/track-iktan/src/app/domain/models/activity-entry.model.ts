export interface ActivityEntry {
  readonly id: string;
  readonly typeId: string;
  /** Descripción elegida; null si el tipo no tiene opciones. */
  readonly option: string | null;
  readonly start: Date;
  /** instant: igual a start. span: null mientras está en curso. */
  readonly end: Date | null;
  /** Texto libre opcional (dosis, observaciones…). */
  readonly note?: string;
}
