import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route, Router, UrlTree, provideRouter } from '@angular/router';

import { HOME_URL, LOGIN_URL, SessionStore } from '../state/session.store';
import { authGuard, guestGuard } from './auth.guards';

function run(guard: typeof authGuard, authenticated: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionStore, useValue: { ready: Promise.resolve(), isAuthenticated: signal(authenticated) } },
    ],
  });
  const router = TestBed.inject(Router);
  const result = TestBed.runInInjectionContext(() => guard({} as Route, [], {} as Parameters<typeof authGuard>[2]));
  return { result: Promise.resolve(result as Promise<boolean | UrlTree>), router };
}

describe('authGuard', () => {
  it('deja pasar con sesión', async () => {
    expect(await run(authGuard, true).result).toBe(true);
  });

  it('sin sesión redirige a login', async () => {
    const { result, router } = run(authGuard, false);
    expect(router.serializeUrl((await result) as UrlTree)).toBe(LOGIN_URL);
  });
});

describe('guestGuard', () => {
  it('deja ver login sin sesión', async () => {
    expect(await run(guestGuard, false).result).toBe(true);
  });

  it('con sesión manda a la app', async () => {
    const { result, router } = run(guestGuard, true);
    expect(router.serializeUrl((await result) as UrlTree)).toBe(HOME_URL);
  });
});
