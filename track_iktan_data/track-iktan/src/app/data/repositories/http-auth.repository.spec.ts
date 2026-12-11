import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FixedClock } from '../../testing/fakes';
import { HttpAuthRepository } from './http-auth.repository';

const API = 'http://api.test';
// payload: {"sub":"9b6f-uuid","email":"ana@example.com"}
const JWT = `h.${btoa(JSON.stringify({ sub: '9b6f-uuid', email: 'ana@example.com' })).replace(/=+$/, '')}.s`;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const clock = new FixedClock(new Date('2026-12-01T12:00:00Z'));
  const repo = new HttpAuthRepository(TestBed.inject(HttpClient), { baseUrl: API, appKey: 'k' }, clock);
  return { repo, ctrl: TestBed.inject(HttpTestingController) };
}

afterEach(() => TestBed.inject(HttpTestingController).verify());

describe('HttpAuthRepository', () => {
  it('login: POST /auth/login y arma la sesión desde el token', async () => {
    const { repo, ctrl } = setup();
    const pending = repo.login('ana@example.com', 'secreto123');

    const req = ctrl.expectOne(`${API}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'ana@example.com', password: 'secreto123' });
    req.flush({ access_token: JWT, token_type: 'bearer', expires_in: 3600 });

    expect(await pending).toEqual({
      token: JWT,
      userId: '9b6f-uuid',
      email: 'ana@example.com',
      expiresAt: new Date('2026-12-01T13:00:00Z'),
    });
  });

  it('register: POST /auth/register y devuelve el usuario', async () => {
    const { repo, ctrl } = setup();
    const pending = repo.register('ana@example.com', 'secreto123');

    const req = ctrl.expectOne(`${API}/auth/register`);
    expect(req.request.method).toBe('POST');
    req.flush({ id: '9b6f-uuid', email: 'ana@example.com', created_at: '2026-12-01T12:00:00Z' }, { status: 201, statusText: 'Created' });

    expect(await pending).toEqual({ id: '9b6f-uuid', email: 'ana@example.com' });
  });
});
