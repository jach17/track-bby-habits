import { PulledChanges, PushOutcome, SyncBatch } from '../models/sync.model';

/** Puerto: servidor de sincronización (la sesión la agrega la capa HTTP). */
export abstract class SyncRemote {
  abstract push(batch: SyncBatch): Promise<PushOutcome>;
  /** `since = 0` devuelve el estado vigente completo, sin lápidas. */
  abstract pull(since: number): Promise<PulledChanges>;
}
