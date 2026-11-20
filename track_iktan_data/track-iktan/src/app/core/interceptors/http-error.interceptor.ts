import { HttpInterceptorFn } from '@angular/common/http';

/**
 * Esqueleto para cuando exista backend. NO está registrado todavía:
 * al añadir HttpClient, agregar `provideHttpClient(withInterceptors([httpErrorInterceptor]))`
 * y mapear errores HTTP a errores de dominio aquí.
 */
export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => next(req);
