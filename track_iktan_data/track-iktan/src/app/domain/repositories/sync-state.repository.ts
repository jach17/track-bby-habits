import { SyncState } from '../models/sync.model';

/** Puerto: estado de sincronización persistido en el dispositivo. */
export abstract class SyncStateRepository {
  abstract get(): Promise<SyncState | null>;
  abstract save(state: SyncState): Promise<void>;
}
