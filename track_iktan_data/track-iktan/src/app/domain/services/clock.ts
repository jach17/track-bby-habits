/** Puerto: fuente de la hora actual (inyectable para pruebas). */
export abstract class Clock {
  abstract now(): Date;
}
