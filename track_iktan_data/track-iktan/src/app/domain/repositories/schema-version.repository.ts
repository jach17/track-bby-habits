/** Puerto: versión del esquema de datos guardado (0 = sin versionar / instalación previa). */
export abstract class SchemaVersionRepository {
  abstract get(): Promise<number>;
  abstract set(version: number): Promise<void>;
}
