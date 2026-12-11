import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';

import { HOME_URL, LOGIN_URL, SessionStore } from '../state/session.store';

/** Solo con sesión; si no, a login. */
export const authGuard: CanMatchFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.ready;
  return store.isAuthenticated() || router.parseUrl(LOGIN_URL);
};

/** Solo sin sesión (pantallas de login/registro); si ya hay, a la app. */
export const guestGuard: CanMatchFn = async () => {
  const store = inject(SessionStore);
  const router = inject(Router);
  await store.ready;
  return !store.isAuthenticated() || router.parseUrl(HOME_URL);
};
