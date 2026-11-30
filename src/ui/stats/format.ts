export const fmtInt = (n: number) => Math.round(n).toLocaleString();

export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h >= 10 || m === 0) return `${Math.round(min / 60)} h`;
  return `${h} h ${m} min`;
}

export const fmtMetres = (m: number) => `${m < 10 ? m.toFixed(1) : fmtInt(m)} m`;

export const fmtSkeins = (s: number) => (s < 10 ? s.toFixed(1) : fmtInt(s));

export const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** 'YYYY-MM-DD' (local) → Date at local noon. */
export function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export const fmtDay = (key: string) =>
  parseDay(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** "62% of the 200 goal" / "Goal met". */
export function goalText(today: number, goal: number): string {
  if (today >= goal) return `Goal of ${fmtInt(goal)} met`;
  return `${Math.floor((100 * Math.max(0, today)) / goal)}% of the ${fmtInt(goal)} goal`;
}
