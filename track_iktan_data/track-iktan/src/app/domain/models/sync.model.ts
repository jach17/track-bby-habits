import { ActivityEntry } from './activity-entry.model';
import { ActivityType } from './activity-type.model';
import { Reminder } from './reminder.model';

/** Versión de un registro tal como viaja al/desde el servidor. `data: null` = eliminado (lápida). */
export interface Versioned<T> {
  readonly id: string;
  readonly data: T | null;
  /** Momento del cambio; el servidor conserva la versión con el valor más reciente. */
  readonly updatedAt: Date;
}

export interface SyncBatch {
  readonly types: readonly Versioned<ActivityType>[];
  readonly entries: readonly Versioned<ActivityEntry>[];
  readonly reminders: readonly Versioned<Reminder>[];
}

/** Cambios del servidor posteriores a una revisión. */
export interface PulledChanges extends SyncBatch {
  /** Espacio activo de la cuenta en el servidor; si cambia, los datos locales son de otro espacio. */
  readonly spaceId: string;
  /** Revisión del usuario en el servidor; se manda como `since` en el siguiente pull. */
  readonly revision: number;
}

export type SyncKind = 'type' | 'entry' | 'reminder';

export interface PushOutcome {
  readonly applied: number;
  /** Ignorados porque el servidor ya tenía una versión igual o más reciente. */
  readonly stale: number;
  readonly rejected: readonly { kind: SyncKind; id: string; reason: string }[];
}

/** Lo que el dispositivo recuerda de la última sincronización. */
export interface SyncState {
  /** Cuenta con la que se sincronizó; si cambia, se empieza de cero. */
  readonly userId: string | null;
  /** Espacio (compartido o personal) al que pertenecen los datos locales; null = aún no se sabe. */
  readonly spaceId?: string | null;
  /** 0 = nunca se ha sincronizado con esta cuenta. */
  readonly revision: number;
  /** `kind:id` -> huella del contenido tal como quedó sincronizado. */
  readonly fingerprints: Readonly<Record<string, string>>;
}

export interface SyncReport {
  readonly pushed: number;
  readonly pulled: number;
  readonly rejected: number;
  /** true si se modificaron datos locales (hay que recargar la UI, el widget y las alarmas). */
  readonly localChanged: boolean;
  /** true si la cuenta cambió de espacio y se reemplazaron los datos locales por los del nuevo. */
  readonly spaceChanged: boolean;
}
