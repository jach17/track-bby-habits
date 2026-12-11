import { InjectionToken } from '@angular/core';

export interface ApiConfig {
  /** URL base sin "/" final, p. ej. http://localhost:8000 */
  readonly baseUrl: string;
  /** Identifica a esta app ante el backend (header X-App-Key). No es un secreto. */
  readonly appKey: string;
}

export const API_CONFIG = new InjectionToken<ApiConfig>('API_CONFIG');

export const isApiRequest = (url: string, config: ApiConfig): boolean => url.startsWith(`${config.baseUrl}/`);
