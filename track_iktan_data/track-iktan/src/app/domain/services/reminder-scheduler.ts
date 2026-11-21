/**
 * Puerto: mantiene programados los avisos del sistema (notificaciones) y el widget
 * de acuerdo con los recordatorios guardados. No-op donde no hay soporte nativo.
 */
export abstract class ReminderScheduler {
  /** Reprograma alarmas/notificaciones y redibuja el widget a partir de lo guardado. */
  abstract sync(): Promise<void>;
  /** Pide permiso para notificar; true si está concedido. */
  abstract requestPermission(): Promise<boolean>;
}
