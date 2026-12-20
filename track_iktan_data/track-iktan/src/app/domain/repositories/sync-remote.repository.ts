import { PulledChanges, PushOutcome, SyncBatch } from '../models/sync.model';

/** Puerto: servidor de sincronización (la sesión la agrega la capa HTTP). */
export abstract class SyncRemote {
  /**
   * Sube cambios al espacio `spaceId`. Lanza SpaceChangedError si la cuenta ya está en otro espacio
   * (se unió o salió desde otro dispositivo): esos datos no deben mezclarse con el nuevo espacio.
   */
  abstract push(batch: SyncBatch, spaceId: string | null): Promise<PushOutcome>;
  /** `since = 0` devuelve el estado vigente completo, sin lápidas. */
  abstract pull(since: number): Promise<PulledChanges>;
}
