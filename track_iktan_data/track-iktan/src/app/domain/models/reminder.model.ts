export interface Reminder {
  readonly id: string;
  readonly name: string;
  /** Cada cuántos minutos se repite. */
  readonly intervalMinutes: number;
  /** Punto desde el que cuenta el intervalo: creación o último "Hecho". */
  readonly anchor: Date;
}
