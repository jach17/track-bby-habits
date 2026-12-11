import { DomainError } from '../errors/domain-error';
import { FakeAuthRepository, FixedClock, InMemorySessionRepository } from '../../testing/fakes';
import { LoginUseCase, LogoutUseCase, RegisterUseCase, RestoreSessionUseCase } from './auth.usecases';

function setup() {
  const clock = new FixedClock(new Date('2026-12-01T12:00:00Z'));
  const auth = new FakeAuthRepository(clock);
  const sessions = new InMemorySessionRepository();
  const login = new LoginUseCase(auth, sessions);
  const register = new RegisterUseCase(auth, login);
  return { clock, auth, sessions, login, register };
}

describe('LoginUseCase', () => {
  it('normaliza el correo, inicia sesión y la guarda', async () => {
    const { auth, sessions, login } = setup();
    auth.users.set('ana@example.com', 'secreto123');

    const session = await login.execute({ email: '  Ana@Example.COM ', password: 'secreto123' });

    expect(session.email).toBe('ana@example.com');
    expect(sessions.value).toEqual(session);
  });

  it('no guarda nada si el backend rechaza las credenciales', async () => {
    const { auth, sessions, login } = setup();
    auth.users.set('ana@example.com', 'secreto123');

    await expect(login.execute({ email: 'ana@example.com', password: 'mala' })).rejects.toThrow('Correo o contraseña incorrectos.');
    expect(sessions.value).toBeNull();
  });

  it.each([
    [{ email: 'no-es-correo', password: 'x' }, 'Escribe un correo válido.'],
    [{ email: 'ana@example.com', password: '' }, 'Escribe tu contraseña.'],
  ])('valida antes de ir a la red: %o', async (input, message) => {
    const { auth, login } = setup();
    await expect(login.execute(input)).rejects.toThrow(message);
    expect(auth.calls).toEqual([]);
  });
});

describe('RegisterUseCase', () => {
  it('crea la cuenta e inicia sesión automáticamente', async () => {
    const { auth, sessions, register } = setup();

    const session = await register.execute({ email: 'Beto@example.com', password: 'secreto123', confirmPassword: 'secreto123' });

    expect(auth.calls).toEqual(['register:beto@example.com', 'login:beto@example.com']);
    expect(sessions.value).toEqual(session);
  });

  it.each([
    [{ email: 'beto@example.com', password: 'corta', confirmPassword: 'corta' }, 'al menos 8 caracteres'],
    [{ email: 'beto@example.com', password: 'secreto123', confirmPassword: 'secreto124' }, 'no coinciden'],
    [{ email: 'beto', password: 'secreto123', confirmPassword: 'secreto123' }, 'correo válido'],
  ])('rechaza datos inválidos sin llamar al backend: %o', async (input, message) => {
    const { auth, register } = setup();
    await expect(register.execute(input)).rejects.toThrow(message);
    expect(auth.calls).toEqual([]);
  });

  it('propaga el error de correo existente', async () => {
    const { auth, sessions, register } = setup();
    auth.users.set('beto@example.com', 'otra');

    await expect(
      register.execute({ email: 'beto@example.com', password: 'secreto123', confirmPassword: 'secreto123' }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(sessions.value).toBeNull();
  });
});

describe('RestoreSessionUseCase / LogoutUseCase', () => {
  const session = (expiresAt: string) => ({ token: 't', userId: 'u', email: 'ana@example.com', expiresAt: new Date(expiresAt) });

  it('devuelve la sesión vigente', async () => {
    const { clock } = setup();
    const repo = new InMemorySessionRepository(session('2026-12-01T13:00:00Z'));
    expect(await new RestoreSessionUseCase(repo, clock).execute()).toEqual(repo.value);
  });

  it('descarta una sesión expirada', async () => {
    const { clock } = setup();
    const repo = new InMemorySessionRepository(session('2026-12-01T12:00:00Z'));
    expect(await new RestoreSessionUseCase(repo, clock).execute()).toBeNull();
    expect(repo.value).toBeNull();
  });

  it('sin sesión guardada devuelve null', async () => {
    const { clock } = setup();
    expect(await new RestoreSessionUseCase(new InMemorySessionRepository(), clock).execute()).toBeNull();
  });

  it('logout borra la sesión', async () => {
    const repo = new InMemorySessionRepository(session('2027-01-01T00:00:00Z'));
    await new LogoutUseCase(repo).execute();
    expect(repo.value).toBeNull();
  });
});
