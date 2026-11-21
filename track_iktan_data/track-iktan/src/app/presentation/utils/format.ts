const pad = (n: number) => String(n).padStart(2, '0');

export function formatTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDay(date: Date, now = new Date()): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Ayer';
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** 3725000 -> "1 h 02 min" · 125000 -> "2 min 05 s" */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h} h ${pad(m)} min`;
  return `${m} min ${pad(s)} s`;
}

/** Valor para <input type="datetime-local"> en hora local: YYYY-MM-DDTHH:mm */
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Etiqueta de encabezado de día: "Hoy · 20/11/2026", "Ayer · ..." o solo la fecha. */
export function formatDayHeader(date: Date, now = new Date()): string {
  const full = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  const rel = formatDay(date, now);
  return rel === full ? full : `${rel} · ${full}`;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** 5400000 -> "1 h 30 min" · 2700000 -> "45 min" (sin segundos, para totales). */
export function formatTotalDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h} h ${pad(m)} min` : `${m} min`;
}

/** "hace 5 min" · "hace 2 h 10 min" · "hace 3 d" */
export function formatAgo(date: Date, now = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return 'justo ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest > 0 ? `hace ${hours} h ${rest} min` : `hace ${hours} h`;
  }
  return `hace ${Math.floor(hours / 24)} d`;
}

/** 8115000 -> "02:15:15" (siempre HH:mm:ss; las horas pueden pasar de 99). */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** 480 -> "cada 8 h" · 90 -> "cada 1 h 30 min" · 45 -> "cada 45 min" */
export function formatInterval(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `cada ${m} min`;
  return m === 0 ? `cada ${h} h` : `cada ${h} h ${m} min`;
}
