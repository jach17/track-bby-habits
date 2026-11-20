/**
 * "Interceptor" de la capa de datos: envuelve un repositorio y registra cada
 * operación (nombre, duración y errores) sin que dominio ni UI se enteren.
 * Equivalente local a un interceptor HTTP mientras no exista backend.
 */
export function withLogging<T extends object>(target: T, label: string): T {
  return new Proxy(target, {
    get(obj, prop, receiver) {
      const value = Reflect.get(obj, prop, receiver);
      if (typeof value !== 'function') return value;

      return (...args: unknown[]) => {
        const started = performance.now();
        const name = `${label}.${String(prop)}`;
        const result = value.apply(obj, args);
        if (!(result instanceof Promise)) return result;
        return result.then(
          (res) => {
            console.debug(`[data] ${name} ok (${(performance.now() - started).toFixed(1)}ms)`);
            return res;
          },
          (err) => {
            console.error(`[data] ${name} falló`, err);
            throw err;
          },
        );
      };
    },
  });
}
