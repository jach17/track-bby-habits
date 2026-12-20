import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { SessionEvents } from '../../core/http/session-events';
import { OfflineError } from '../../domain/errors/offline-error';
import { Session } from '../../domain/models/session.model';
import {
  LoginUseCase, LogoutUseCase, RegisterUseCase, RestoreSessionUseCase,
} from '../../domain/usecases/auth.usecases';
import { FakeAuthRepository, FixedClock, InMemorySessionRepository } from '../../testing/fakes';
import { PrepareAccountDataUseCase } from '../../domain/usecases/prepare-account-data.usecase';
import { LocalDataReloader } from './local-data-reloader';
import { HOME_URL, LOGIN_URL, SessionStore } from './session.store';

const valid = (email = 'ana@example.com'): Session => ({
  token: `token-${email}`, userId: 'u', email, expiresAt: new Date('2026-12-01T13:00:00Z'),
});

function setup(saved: Session | null = null) {
  const clock = new FixedClock(new Date('2026-12-01T12:00:00Z'));
  const auth = new FakeAuthRepository(clock);
  auth.users.set('ana@example.com', 'secreto123');
  const sessions = new InMemorySessionRepository(saved);
  const login = new LoginUseCase(auth, sessions);
  const navigate = vi.fn().mockResolvedValue(true);
  const prepare = { execute: vi.fn().mockResolvedValue(false) };
  const reloader = { reload: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: { navigateByUrl: navigate } },
      { provide: LoginUseCase, useValue: login },
      { provide: RegisterUseCase, useValue: new RegisterUseCase(auth, login) },
      { provide: LogoutUseCase, useValue: new LogoutUseCase(sessions) },
      { provide: RestoreSessionUseCase, useValue: new RestoreSessionUseCase(sessions, clock) },
      { provide: PrepareAccountDataUseCase, useValue: prepare },
      { provide: LocalDataReloader, useValue: reloader },
    ],
  });
  return { store: TestBed.inject(SessionStore), events: TestBed.inject(SessionEvents), auth, sessions, navigate, prepare, reloader };
}

describe('SessionStore', () => {
  it('restaura la sesión guardada y comparte el token con la capa HTTP', async () => {
    const { store, events } = setup(valid());
    await store.ready;
    expect(store.isAuthenticated()).toBe(true);
    expect(events.token).toBe('token-ana@example.com');
  });

  it('sin sesión guardada queda sin autenticar', async () => {
    const { store, events } = setup();
    await store.ready;
    expect(store.isAuthenticated()).toBe(false);
    expect(events.token).toBeNull();
  });

  it('login correcto guarda la sesión y navega a la app', async () => {
    const { store, sessions, navigate } = setup();
    expect(await store.login({ email: 'ana@example.com', password: 'secreto123' })).toBe(true);
    expect(store.session()?.email).toBe('ana@example.com');
    expect(sessions.value).not.toBeNull();
    expect(navigate).toHaveBeenCalledWith(HOME_URL, { replaceUrl: true });
    expect(store.busy()).toBe(false);
  });

  it('al entrar con otra cuenta recarga los datos locales antes de mostrar la app', async () => {
    const { store, prepare, reloader, navigate } = setup();
    await store.ready;
    prepare.execute.mockResolvedValue(true);
    expect(await store.login({ email: 'ana@example.com', password: 'secreto123' })).toBe(true);
    expect(prepare.execute).toHaveBeenCalledWith(store.session()!.userId);
    expect(reloader.reload).toHaveBeenCalled();
    expect(reloader.reload.mock.invocationCallOrder[0]).toBeLessThan(navigate.mock.invocationCallOrder[0]);
  });

  it('con la misma cuenta no recarga nada', async () => {
    const { store, prepare, reloader } = setup();
    await store.login({ email: 'ana@example.com', password: 'secreto123' });
    expect(prepare.execute).toHaveBeenCalled();
    expect(reloader.reload).not.toHaveBeenCalled();
  });

  it('login fallido muestra el error y no navega', async () => {
    const { store, navigate } = setup();
    expect(await store.login({ email: 'ana@example.com', password: 'mala' })).toBe(false);
    expect(store.error()).toBe('Correo o contraseña incorrectos.');
    expect(store.isAuthenticated()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sin conexión muestra el mensaje de OfflineError', async () => {
    const { store, auth } = setup();
    vi.spyOn(auth, 'login').mockRejectedValue(new OfflineError());
    await store.login({ email: 'ana@example.com', password: 'secreto123' });
    expect(store.error()).toContain('No hay conexión');
  });

  it('registro crea la cuenta e inicia sesión', async () => {
    const { store, navigate } = setup();
    const ok = await store.register({ email: 'beto@example.com', password: 'secreto123', confirmPassword: 'secreto123' });
    expect(ok).toBe(true);
    expect(store.session()?.email).toBe('beto@example.com');
    expect(navigate).toHaveBeenCalledWith(HOME_URL, { replaceUrl: true });
  });

  it('logout limpia sesión y token y vuelve a login', async () => {
    const { store, events, sessions, navigate } = setup(valid());
    await store.ready;
    await store.logout();
    expect(store.isAuthenticated()).toBe(false);
    expect(events.token).toBeNull();
    expect(sessions.value).toBeNull();
    expect(navigate).toHaveBeenCalledWith(LOGIN_URL, { replaceUrl: true });
  });

  it('cuando la API rechaza el token cierra sesión con aviso', async () => {
    const { store, events } = setup(valid());
    await store.ready;
    events.notifyExpired();
    await vi.waitFor(() => expect(store.isAuthenticated()).toBe(false));
    expect(store.error()).toContain('expiró');
  });
});
