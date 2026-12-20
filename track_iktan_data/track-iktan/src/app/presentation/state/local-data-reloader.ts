/**
 * Recarga en pantalla (y en widget / alarmas) los datos guardados. Lo implementa ActivitiesStore;
 * SessionStore lo usa tras cambiar de cuenta sin depender de todo el store de actividades.
 */
export abstract class LocalDataReloader {
  abstract reload(): Promise<boolean>;
}
