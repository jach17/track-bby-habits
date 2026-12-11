import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { DomainError } from '../../domain/errors/domain-error';
import { OfflineError } from '../../domain/errors/offline-error';
import { API_CONFIG } from './api-config';
import { appKeyInterceptor, authInterceptor, httpErrorInterceptor, toDomainError } from './interceptors';
import { decodeJwtPayload } from './jwt';
import { SessionEvents } from './session-events';

const API = 'http://api.test';

function setup(token: string | null = null) {
  TestBed.configureTestingModule({
    providers: [
      { provide: API_CONFIG, useValue: { baseUrl: API, appKey: 'k-123' } },
      provideHttpClient(withInterceptors([httpErrorInterceptor, appKeyInterceptor, authInterceptor])),
      provideHttpClientTesting(),
    ],
  });
  const events = TestBed.inject(SessionEvents);
  events.token = token;
  const expired = vi.fn();
  events.expired$.subscribe(expired);
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController), expired };
}

describe('appKeyInterceptor / authInterceptor', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('agrega X-App-Key y Bearer a las llamadas al backend', async () => {
    const { http, ctrl } = setup('jwt-abc');
    const done = firstValueFrom(http.get(`${API}/sync/pull`));

    const req = ctrl.expectOne(`${API}/sync/pull`);
    expect(req.request.headers.get('X-App-Key')).toBe('k-123');
    expect(req.request.headers.get('Authorization')).toBe('Bearer jwt-abc');
    req.flush({});
    await done;
  });

  it('no envía el Bearer a login/registro', async () => {
    const { http, ctrl } = setup('jwt-abc');
    const done = firstValueFrom(http.post(`${API}/auth/login`, {}));

    const req = ctrl.expectOne(`${API}/auth/login`);
    expect(req.request.headers.get('X-App-Key')).toBe('k-123');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
    await done;
  });

  it('no filtra headers a otros dominios', async () => {
    const { http, ctrl } = setup('jwt-abc');
    const done = firstValueFrom(http.get('https://otro.example/x'));

    const req = ctrl.expectOne('https://otro.example/x');
    expect(req.request.headers.has('X-App-Key')).toBe(false);
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
    await done;
  });

  it('un 401 en ruta protegida avisa sesión expirada y llega como DomainError', async () => {
    const { http, ctrl, expired } = setup('jwt-viejo');
    const done = firstValueFrom(http.get(`${API}/users/me`));

    ctrl.expectOne(`${API}/users/me`).flush({ detail: 'Sesión inválida o expirada.' }, { status: 401, statusText: 'Unauthorized' });

    await expect(done).rejects.toThrow('Sesión inválida o expirada.');
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('un 401 en login es "credenciales incorrectas", no sesión expirada', async () => {
    const { http, ctrl, expired } = setup();
    const done = firstValueFrom(http.post(`${API}/auth/login`, {}));

    ctrl.expectOne(`${API}/auth/login`).flush({ detail: 'Correo o contraseña incorrectos.' }, { status: 401, statusText: 'Unauthorized' });

    await expect(done).rejects.toThrow('Correo o contraseña incorrectos.');
    expect(expired).not.toHaveBeenCalled();
  });
});

describe('toDomainError', () => {
  const res = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

  it('sin respuesta (status 0) es OfflineError', () => {
    expect(toDomainError(res(0))).toBeInstanceOf(OfflineError);
  });

  it('5xx es OfflineError (servidor no disponible)', () => {
    const err = toDomainError(res(503));
    expect(err).toBeInstanceOf(OfflineError);
    expect((err as Error).message).toContain('no está disponible');
  });

  it('usa el "detail" del backend cuando es texto', () => {
    const err = toDomainError(res(409, { detail: 'Ya existe una cuenta con ese correo.' }));
    expect(err).toBeInstanceOf(DomainError);
    expect((err as Error).message).toBe('Ya existe una cuenta con ese correo.');
  });

  it('422 de validación (detail en lista) da un mensaje genérico', () => {
    const err = toDomainError(res(422, { detail: [{ loc: ['body', 'email'], msg: 'x' }] }));
    expect((err as Error).message).toBe('Revisa los datos ingresados.');
  });

  it('deja pasar errores que no son HTTP', () => {
    const original = new Error('otro');
    expect(toDomainError(original)).toBe(original);
  });
});

describe('decodeJwtPayload', () => {
  it('lee el payload base64url (incluye caracteres no ASCII)', () => {
    const payload = { sub: 'u-1', email: 'josé@example.com' };
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(payload))))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeJwtPayload(`h.${b64}.s`)).toEqual(payload);
  });

  it('falla con un token mal formado', () => {
    expect(() => decodeJwtPayload('sin-puntos')).toThrow();
  });
});
