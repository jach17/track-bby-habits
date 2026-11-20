import { IdGenerator } from '../../domain/services/id-generator';

export class UuidGenerator extends IdGenerator {
  next(): string {
    return crypto.randomUUID();
  }
}
