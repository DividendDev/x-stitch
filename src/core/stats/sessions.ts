/**
 * Stitching sessions: consecutive stitch changes with no gap longer than
 * IDLE_MS. Used for time-on-pattern, pace and daily history.
 */
export interface Session {
  start: number;
  end: number;
  /** Net stitches marked (unmarks and undos subtract). */
  stitches: number;
}

export const IDLE_MS = 5 * 60_000;
/** Time credited before the first stitch of a session (threading, finding the spot). */
export const SESSION_LEAD_MS = 30_000;
/** Below this much stitching time a pace figure is too noisy to show. */
export const MIN_RATE_MS = 2 * 60_000;

export function recordActivity(
  sessions: readonly Session[],
  at: number,
  delta: number,
  idleMs = IDLE_MS,
): Session[] {
  if (delta === 0) return sessions.slice();
  const last = sessions[sessions.length - 1];
  if (last && at >= last.start && at - last.end <= idleMs) {
    return [
      ...sessions.slice(0, -1),
      { start: last.start, end: Math.max(last.end, at), stitches: last.stitches + delta },
    ];
  }
  return [...sessions, { start: at, end: at, stitches: delta }];
}

export function activeMs(s: Session): number {
  return s.end - s.start + SESSION_LEAD_MS;
}

export function totalActiveMs(sessions: readonly Session[]): number {
  return sessions.reduce((t, s) => t + activeMs(s), 0);
}

/** Stitches per hour over the given sessions, or null when there's too little data. */
export function stitchesPerHour(sessions: readonly Session[]): number | null {
  let ms = 0;
  let stitches = 0;
  for (const s of sessions) {
    if (s.stitches <= 0) continue;
    ms += activeMs(s);
    stitches += s.stitches;
  }
  if (ms < MIN_RATE_MS || stitches <= 0) return null;
  return stitches / (ms / 3_600_000);
}

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Net stitches per day for the last `days` days ending today (oldest first). Sessions count on their start day. */
export function stitchesByDay(
  sessions: readonly Session[],
  days: number,
  now: number,
  key: (t: number) => string = dayKey,
): { day: string; stitches: number }[] {
  const totals = new Map<string, number>();
  for (const s of sessions) totals.set(key(s.start), (totals.get(key(s.start)) ?? 0) + s.stitches);
  const out: { day: string; stitches: number }[] = [];
  const today = new Date(now);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 12).getTime();
    const k = key(d);
    out.push({ day: k, stitches: totals.get(k) ?? 0 });
  }
  return out;
}

/** Average net stitches on days that had any stitching, or null with no such days. */
export function perStitchingDay(
  sessions: readonly Session[],
  key: (t: number) => string = dayKey,
): number | null {
  const totals = new Map<string, number>();
  for (const s of sessions) totals.set(key(s.start), (totals.get(key(s.start)) ?? 0) + s.stitches);
  let n = 0;
  let sum = 0;
  for (const v of totals.values()) {
    if (v <= 0) continue;
    n++;
    sum += v;
  }
  return n ? sum / n : null;
}

/** Best single day ever (net stitches). */
export function bestDay(sessions: readonly Session[], key: (t: number) => string = dayKey) {
  const totals = new Map<string, number>();
  for (const s of sessions) totals.set(key(s.start), (totals.get(key(s.start)) ?? 0) + s.stitches);
  let best: { day: string; stitches: number } | null = null;
  for (const [day, stitches] of totals)
    if (stitches > 0 && (!best || stitches > best.stitches)) best = { day, stitches };
  return best;
}

/**
 * Consecutive days with stitching (at least `min` stitches, e.g. a daily goal),
 * ending today (or yesterday if today has not reached it yet).
 */
export function streakDays(
  sessions: readonly Session[],
  now: number,
  key: (t: number) => string = dayKey,
  min = 1,
): number {
  const active = new Map<string, number>();
  for (const s of sessions) active.set(key(s.start), (active.get(key(s.start)) ?? 0) + s.stitches);
  const has = (offset: number) => {
    const t = new Date(now);
    return (
      (active.get(
        key(new Date(t.getFullYear(), t.getMonth(), t.getDate() - offset, 12).getTime()),
      ) ?? 0) >= Math.max(1, min)
    );
  };
  const start = has(0) ? 0 : has(1) ? 1 : -1;
  if (start < 0) return 0;
  let n = 0;
  while (has(start + n)) n++;
  return n;
}
