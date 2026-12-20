import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { ConflictError } from '../../domain/errors/conflict-error';
import { DomainError } from '../../domain/errors/domain-error';
import { OfflineError } from '../../domain/errors/offline-error';
import { API_CONFIG, isApiRequest } from './api-config';
import { SessionEvents } from './session-events';

/** Rutas públicas: un 401 ahí es "credenciales incorrectas", no "sesión expirada". */
const PUBLIC_PATHS = ['/auth/login', '/auth/register'];

/** Identifica a la app en cada llamada al backend. */
export const appKeyInterceptor: HttpInterceptorFn = (req, next) => {
  const config = inject(API_CONFIG);
  if (!isApiRequest(req.url, config)) return next(req);
  return next(req.clone({ setHeaders: { 'X-App-Key': config.appKey } }));
};

/** Agrega el Bearer y avisa si el servidor rechaza la sesión. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const config = inject(API_CONFIG);
  const events = inject(SessionEvents);
  if (!isApiRequest(req.url, config)) return next(req);

  const isPublic = PUBLIC_PATHS.some((p) => req.url === `${config.baseUrl}${p}`);
  const token = events.token;
  const authed = token && !isPublic ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authed).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401 && !isPublic) events.notifyExpired();
      return throwError(() => err);
    }),
  );
};

/** Traduce errores HTTP a errores de dominio con mensajes para el usuario. */
export const httpErrorInterceptor: HttpInterceptorFn = (req, next) =>
  next(req).pipe(catchError((err: unknown) => throwError(() => toDomainError(err))));

export function toDomainError(err: unknown): unknown {
  if (!(err instanceof HttpErrorResponse)) return err;
  if (err.status === 0) return new OfflineError();
  const detail: unknown = err.error?.detail;
  if (err.status === 422) return new DomainError(typeof detail === 'string' ? detail : 'Revisa los datos ingresados.');
  if (err.status >= 500) return new OfflineError('El servidor no está disponible. Intenta más tarde.');
  if (err.status === 401 && typeof detail !== 'string') return new DomainError('Tu sesión expiró. Inicia sesión de nuevo.');
  if (err.status === 409) return new ConflictError(typeof detail === 'string' ? detail : 'La operación entra en conflicto con datos actuales.');
  return new DomainError(typeof detail === 'string' ? detail : 'No se pudo completar la operación.');
}
