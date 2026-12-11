import { DomainError } from './domain-error';

/** No se pudo contactar al servidor (sin red o API caída). Los datos locales siguen funcionando. */
export class OfflineError extends DomainError {
  constructor(message = 'No hay conexión con el servidor. Intenta de nuevo más tarde.') {
    super(message);
    this.name = 'OfflineError';
  }
}
