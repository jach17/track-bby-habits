/** Sesión del usuario autenticado contra el backend. */
export interface Session {
  /** JWT firmado por la API; se envía como `Authorization: Bearer`. */
  readonly token: string;
  readonly userId: string;
  readonly email: string;
  readonly expiresAt: Date;
}

export interface AuthUser {
  readonly id: string;
  readonly email: string;
}
