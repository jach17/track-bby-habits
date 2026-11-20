/** Puerto: generación de identificadores únicos. */
export abstract class IdGenerator {
  abstract next(): string;
}
