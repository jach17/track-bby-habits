import { DomainError } from './domain-error';

/** El servidor rechazó la operación por conflicto con su estado actual (HTTP 409). */
export class ConflictError extends DomainError {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}
