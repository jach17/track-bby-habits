import { SyncState } from '../../domain/models/sync.model';
import { SyncStateRepository } from '../../domain/repositories/sync-state.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';

/** Clave propia: el código nativo (widget, alarmas) no la lee, así que no ve lápidas ni huellas. */
const KEY = 'sync_state';

export class PreferencesSyncStateRepository extends SyncStateRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async get(): Promise<SyncState | null> {
    const s = await this.source.read<SyncState>(KEY);
    if (!s || typeof s.revision !== 'number' || typeof s.fingerprints !== 'object') return null;
    return s;
  }

  save(state: SyncState): Promise<void> {
    return this.source.write(KEY, state);
  }
}
