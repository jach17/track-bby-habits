import { SchemaVersionRepository } from '../../domain/repositories/schema-version.repository';
import { PreferencesDatasource } from '../datasources/preferences.datasource';

const KEY = 'schema_version';

export class PreferencesSchemaVersionRepository extends SchemaVersionRepository {
  constructor(private readonly source: PreferencesDatasource) {
    super();
  }

  async get(): Promise<number> {
    return (await this.source.read<number>(KEY)) ?? 0;
  }

  set(version: number): Promise<void> {
    return this.source.write(KEY, version);
  }
}
