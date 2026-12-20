import { DomainError } from './domain-error';

/** La cuenta cambió de espacio en el servidor: los datos locales son de otro espacio. */
export class SpaceChangedError extends DomainError {
  constructor() {
    super('Tu cuenta cambió de espacio compartido.');
    this.name = 'SpaceChangedError';
  }
}
