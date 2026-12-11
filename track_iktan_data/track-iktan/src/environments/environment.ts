// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.

export const environment = {
  production: false,
  api: {
    // Navegador / ionic serve. Emulador Android: http://10.0.2.2:8000 · Dispositivo: IP de tu máquina.
    baseUrl: 'http://localhost:8000',
    // Debe estar en APP_KEYS del backend (.env).
    appKey: 'dev-app-key',
  },
};
