import { DomainError } from '../errors/domain-error';
import { Session } from '../models/session.model';
import { AuthRepository } from '../repositories/auth.repository';
import { SessionRepository } from '../repositories/session.repository';
import { Clock } from '../services/clock';

export const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface Credentials {
  email: string;
  password: string;
}

/** Normaliza y valida antes de ir a la red (mismas reglas que el backend). */
function validCredentials({ email, password }: Credentials, checkLength: boolean): Credentials {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_RE.test(normalized)) throw new DomainError('Escribe un correo válido.');
  if (!password) throw new DomainError('Escribe tu contraseña.');
  if (checkLength && password.length < MIN_PASSWORD_LENGTH) {
    throw new DomainError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  return { email: normalized, password };
}

export class LoginUseCase {
  constructor(
    private readonly auth: AuthRepository,
    private readonly sessions: SessionRepository,
  ) {}

  async execute(input: Credentials): Promise<Session> {
    const { email, password } = validCredentials(input, false);
    const session = await this.auth.login(email, password);
    await this.sessions.save(session);
    return session;
  }
}

/** Crea la cuenta e inicia sesión con ella. */
export class RegisterUseCase {
  constructor(
    private readonly auth: AuthRepository,
    private readonly login: LoginUseCase,
  ) {}

  async execute(input: Credentials & { confirmPassword: string }): Promise<Session> {
    const creds = validCredentials(input, true);
    if (input.password !== input.confirmPassword) throw new DomainError('Las contraseñas no coinciden.');
    await this.auth.register(creds.email, creds.password);
    return this.login.execute(creds);
  }
}

export class LogoutUseCase {
  constructor(private readonly sessions: SessionRepository) {}

  execute(): Promise<void> {
    return this.sessions.clear();
  }
}

/** Sesión guardada vigente, o null (y se descarta) si no hay o ya expiró. */
export class RestoreSessionUseCase {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<Session | null> {
    const session = await this.sessions.get();
    if (!session) return null;
    if (session.expiresAt.getTime() <= this.clock.now().getTime()) {
      await this.sessions.clear();
      return null;
    }
    return session;
  }
}
