/**
 * instant: se registra completada en un solo toque (alimento, pañal).
 * span:    tiene inicio y fin (siesta).
 */
export type ActivityMode = 'instant' | 'span';

export interface ActivityType {
  readonly id: string;
  readonly name: string;
  /** Emoji o texto corto usado como icono. */
  readonly icon: string;
  readonly mode: ActivityMode;
  /** Descripciones elegibles (ej. Pecho / Fórmula). Vacío = sin descripción. */
  readonly options: readonly string[];
}
