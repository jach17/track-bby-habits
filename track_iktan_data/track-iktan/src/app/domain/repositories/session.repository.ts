import { Session } from '../models/session.model';

/** Puerto: sesión persistida en el dispositivo. */
export abstract class SessionRepository {
  abstract get(): Promise<Session | null>;
  abstract save(session: Session): Promise<void>;
  abstract clear(): Promise<void>;
}
