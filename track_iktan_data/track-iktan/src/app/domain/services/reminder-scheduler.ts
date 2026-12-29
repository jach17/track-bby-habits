/**
 * Puerto: mantiene programados los avisos del sistema (notificaciones) y el widget
 * de acuerdo con los recordatorios guardados. No-op donde no hay soporte nativo.
 */
export abstract class ReminderScheduler {
  /** Reprograma alarmas/notificaciones y redibuja el widget a partir de lo guardado. */
  abstract sync(): Promise<void>;
  /** Pide permiso para notificar; true si está concedido. */
  abstract requestPermission(): Promise<boolean>;
  /** Nombre del sonido que suena al vencer un recordatorio; null si no se puede elegir aquí. */
  abstract soundName(): Promise<string | null>;
  /** Abre el selector de sonidos del sistema y devuelve el nombre del elegido (null si no se puede elegir). */
  abstract pickSound(): Promise<string | null>;
}
