import { skeinsNeeded, threadMetres } from '../pattern/stats';
import {
  bestDay,
  dayKey,
  perStitchingDay,
  stitchesByDay,
  stitchesPerHour,
  streakDays,
  totalActiveMs,
  type Session,
} from './sessions';

const WEEK_MS = 7 * 86_400_000;

export interface PatternStatsInput {
  totalByColour: ArrayLike<number>;
  doneByColour: ArrayLike<number>;
  fabricCount: number;
  sessions: readonly Session[];
}

export interface PatternStats {
  stitches: { total: number; done: number; remaining: number; percent: number };
  colours: {
    total: number;
    complete: number;
    started: number;
    untouched: number;
    remaining: number;
  };
  skeins: { total: number; used: number; remaining: number };
  /** Stitching thread length in metres (2 strands). */
  metres: { total: number; used: number; remaining: number };
  time: {
    activeMs: number;
    sessions: number;
    perHour: number | null;
    recentPerHour: number | null;
    today: number;
    etaMs: number | null;
    /** Average stitches on a day you stitch. */
    perDay: number | null;
    /** Stitching days left at that average. */
    etaDays: number | null;
    firstAt: number | null;
    lastAt: number | null;
  };
  days: { day: string; stitches: number }[];
}

export function patternStats(input: PatternStatsInput, now: number, days = 14): PatternStats {
  let total = 0;
  let done = 0;
  let complete = 0;
  let started = 0;
  let untouched = 0;
  let coloursTotal = 0;
  for (let i = 0; i < input.totalByColour.length; i++) {
    const t = input.totalByColour[i];
    const d = input.doneByColour[i];
    if (t === 0) continue;
    coloursTotal++;
    total += t;
    done += d;
    if (d >= t) complete++;
    else if (d > 0) started++;
    else untouched++;
  }
  const remaining = total - done;
  const sessions = input.sessions;
  const perHour = stitchesPerHour(sessions);
  const recentPerHour = stitchesPerHour(sessions.filter((s) => s.start >= now - WEEK_MS));
  const pace = recentPerHour ?? perHour;
  const history = stitchesByDay(sessions, days, now);
  const perDay = perStitchingDay(sessions);
  return {
    stitches: { total, done, remaining, percent: total ? (100 * done) / total : 0 },
    colours: {
      total: coloursTotal,
      complete,
      started,
      untouched,
      remaining: coloursTotal - complete,
    },
    skeins: {
      total: skeinsNeeded(total, input.fabricCount),
      used: skeinsNeeded(done, input.fabricCount),
      remaining: skeinsNeeded(remaining, input.fabricCount),
    },
    metres: {
      total: threadMetres(total, input.fabricCount),
      used: threadMetres(done, input.fabricCount),
      remaining: threadMetres(remaining, input.fabricCount),
    },
    time: {
      activeMs: totalActiveMs(sessions),
      sessions: sessions.length,
      perHour,
      recentPerHour,
      today: history[history.length - 1]?.stitches ?? 0,
      etaMs: pace && remaining > 0 ? (remaining / pace) * 3_600_000 : null,
      perDay,
      etaDays: perDay && remaining > 0 ? Math.ceil(remaining / perDay) : null,
      firstAt: sessions[0]?.start ?? null,
      lastAt: sessions[sessions.length - 1]?.end ?? null,
    },
    days: history,
  };
}

export interface LibraryStatsInput {
  patterns: { total: number; done: number; sessions: readonly Session[] }[];
}

export interface LibraryStats {
  patterns: { total: number; finished: number; inProgress: number; notStarted: number };
  stitches: { done: number; thisWeek: number; today: number };
  time: { activeMs: number; perHour: number | null; sessions: number };
  /** Days in a row meeting the daily goal (or with any stitching when there is none). */
  streak: number;
  /** Daily goal progress; null when no goal is set. */
  goal: { target: number; today: number; daysMet: number } | null;
  best: { day: string; stitches: number } | null;
  days: { day: string; stitches: number }[];
}

export function libraryStats(
  input: LibraryStatsInput,
  now: number,
  days = 14,
  goal = 0,
): LibraryStats {
  const all = input.patterns.flatMap((p) => p.sessions).sort((a, b) => a.start - b.start);
  const history = stitchesByDay(all, days, now);
  let finished = 0;
  let inProgress = 0;
  let notStarted = 0;
  let done = 0;
  for (const p of input.patterns) {
    done += p.done;
    if (p.total > 0 && p.done >= p.total) finished++;
    else if (p.done > 0) inProgress++;
    else notStarted++;
  }
  return {
    patterns: { total: input.patterns.length, finished, inProgress, notStarted },
    stitches: {
      done,
      thisWeek: history.slice(-7).reduce((t, d) => t + d.stitches, 0),
      today: history[history.length - 1]?.stitches ?? 0,
    },
    time: { activeMs: totalActiveMs(all), perHour: stitchesPerHour(all), sessions: all.length },
    streak: streakDays(all, now, dayKey, goal),
    goal:
      goal > 0
        ? {
            target: goal,
            today: history[history.length - 1]?.stitches ?? 0,
            daysMet: history.filter((d) => d.stitches >= goal).length,
          }
        : null,
    best: bestDay(all),
    days: history,
  };
}
