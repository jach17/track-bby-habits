import { AuthUser, Session } from '../models/session.model';

/** Puerto: autenticación contra el backend. */
export abstract class AuthRepository {
  abstract register(email: string, password: string): Promise<AuthUser>;
  abstract login(email: string, password: string): Promise<Session>;
}
