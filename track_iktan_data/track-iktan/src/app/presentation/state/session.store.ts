import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

import { SessionEvents } from '../../core/http/session-events';
import { DomainError } from '../../domain/errors/domain-error';
import { Session } from '../../domain/models/session.model';
import {
  Credentials, LoginUseCase, LogoutUseCase, RegisterUseCase, RestoreSessionUseCase,
} from '../../domain/usecases/auth.usecases';

export const LOGIN_URL = '/auth/login';
export const HOME_URL = '/today';

/** Estado de autenticación para la UI. Las reglas viven en los casos de uso. */
@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly loginUc = inject(LoginUseCase);
  private readonly registerUc = inject(RegisterUseCase);
  private readonly logoutUc = inject(LogoutUseCase);
  private readonly restoreUc = inject(RestoreSessionUseCase);
  private readonly events = inject(SessionEvents);
  private readonly router = inject(Router);

  readonly session = signal<Session | null>(null);
  readonly isAuthenticated = computed(() => this.session() !== null);
  readonly busy = signal(false);
  /** Mensaje del último intento fallido de login/registro. */
  readonly error = signal<string | null>(null);

  /** Se resuelve cuando la sesión guardada ya se leyó (los guards esperan esto). */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.restoreUc.execute().then(
      (s) => this.setSession(s),
      () => this.setSession(null),
    );
    // El backend rechazó el token (expirado/revocado): se cierra sesión y se pide login.
    this.events.expired$.subscribe(() => void this.logout('Tu sesión expiró. Inicia sesión de nuevo.'));
  }

  login(input: Credentials): Promise<boolean> {
    return this.attempt(() => this.loginUc.execute(input));
  }

  register(input: Credentials & { confirmPassword: string }): Promise<boolean> {
    return this.attempt(() => this.registerUc.execute(input));
  }

  /** Cierra sesión. Los datos locales se conservan (local-first). */
  async logout(reason?: string): Promise<void> {
    await this.logoutUc.execute();
    this.setSession(null);
    this.error.set(reason ?? null);
    await this.router.navigateByUrl(LOGIN_URL, { replaceUrl: true });
  }

  clearError(): void {
    this.error.set(null);
  }

  private async attempt(op: () => Promise<Session>): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.setSession(await op());
      await this.router.navigateByUrl(HOME_URL, { replaceUrl: true });
      return true;
    } catch (err) {
      if (!(err instanceof DomainError)) console.error(err);
      this.error.set(err instanceof DomainError ? err.message : 'Ocurrió un error inesperado.');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private setSession(session: Session | null): void {
    this.session.set(session);
    this.events.token = session?.token ?? null;
  }
}
