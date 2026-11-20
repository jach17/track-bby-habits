/** Error de regla de negocio; el mensaje es apto para mostrarse al usuario. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}
