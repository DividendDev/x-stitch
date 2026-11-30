import { describe, expect, it } from 'vitest';
import {
  IDLE_MS,
  MIN_RATE_MS,
  SESSION_LEAD_MS,
  bestDay,
  dayKey,
  perStitchingDay,
  recordActivity,
  stitchesByDay,
  stitchesPerHour,
  streakDays,
  totalActiveMs,
  type Session,
} from '../../../src/core/stats/sessions';

const MIN = 60_000;
const day = (d: number, h = 12, m = 0) => new Date(2026, 10, d, h, m).getTime();

describe('recordActivity', () => {
  it('starts a session on first activity', () => {
    expect(recordActivity([], 1000, 3)).toEqual([{ start: 1000, end: 1000, stitches: 3 }]);
  });

  it('extends the last session within the idle gap', () => {
    let s = recordActivity([], 0, 1);
    s = recordActivity(s, IDLE_MS - 1, 2);
    expect(s).toEqual([{ start: 0, end: IDLE_MS - 1, stitches: 3 }]);
  });

  it('starts a new session after the idle gap', () => {
    let s = recordActivity([], 0, 1);
    s = recordActivity(s, IDLE_MS + 1, 2);
    expect(s).toHaveLength(2);
    expect(s[1]).toEqual({ start: IDLE_MS + 1, end: IDLE_MS + 1, stitches: 2 });
  });

  it('nets out unmarks and ignores zero deltas', () => {
    let s = recordActivity([], 0, 5);
    s = recordActivity(s, MIN, -2);
    s = recordActivity(s, 2 * MIN, 0);
    expect(s).toEqual([{ start: 0, end: MIN, stitches: 3 }]);
  });

  it('does not mutate its input', () => {
    const before: Session[] = [{ start: 0, end: 0, stitches: 1 }];
    recordActivity(before, MIN, 1);
    expect(before).toEqual([{ start: 0, end: 0, stitches: 1 }]);
  });

  it('starts a new session when the clock goes backwards', () => {
    const s = recordActivity([{ start: 10 * MIN, end: 11 * MIN, stitches: 1 }], 5 * MIN, 1);
    expect(s).toHaveLength(2);
  });
});

describe('time and pace', () => {
  it('credits a lead-in per session', () => {
    const s: Session[] = [
      { start: 0, end: 10 * MIN, stitches: 100 },
      { start: 60 * MIN, end: 70 * MIN, stitches: 100 },
    ];
    expect(totalActiveMs(s)).toBe(20 * MIN + 2 * SESSION_LEAD_MS);
  });

  it('computes stitches per hour from positive sessions', () => {
    const s: Session[] = [
      { start: 0, end: 60 * MIN - SESSION_LEAD_MS, stitches: 300 },
      { start: 90 * MIN, end: 91 * MIN, stitches: -20 },
    ];
    expect(stitchesPerHour(s)).toBeCloseTo(300);
  });

  it('returns null with too little stitching time', () => {
    expect(stitchesPerHour([])).toBeNull();
    expect(stitchesPerHour([{ start: 0, end: MIN_RATE_MS / 4, stitches: 50 }])).toBeNull();
  });
});

describe('days', () => {
  it('formats local day keys', () => {
    expect(dayKey(day(3, 0, 5))).toBe('2026-11-03');
    expect(dayKey(day(3, 23, 59))).toBe('2026-11-03');
  });

  it('buckets sessions by start day, oldest first, padding empty days', () => {
    const s: Session[] = [
      { start: day(10, 9), end: day(10, 10), stitches: 40 },
      { start: day(10, 20), end: day(10, 21), stitches: 10 },
      { start: day(12, 9), end: day(12, 10), stitches: 7 },
    ];
    const out = stitchesByDay(s, 4, day(12, 22));
    expect(out).toEqual([
      { day: '2026-11-09', stitches: 0 },
      { day: '2026-11-10', stitches: 50 },
      { day: '2026-11-11', stitches: 0 },
      { day: '2026-11-12', stitches: 7 },
    ]);
  });

  it('finds the best day', () => {
    const s: Session[] = [
      { start: day(1), end: day(1), stitches: 30 },
      { start: day(2), end: day(2), stitches: 20 },
      { start: day(2, 18), end: day(2, 18), stitches: 20 },
    ];
    expect(bestDay(s)).toEqual({ day: '2026-11-02', stitches: 40 });
    expect(bestDay([])).toBeNull();
  });

  it('averages over days with stitching only', () => {
    const s: Session[] = [
      { start: day(1), end: day(1), stitches: 30 },
      { start: day(1, 20), end: day(1, 20), stitches: 30 },
      { start: day(5), end: day(5), stitches: 20 },
      { start: day(6), end: day(6), stitches: -5 },
    ];
    expect(perStitchingDay(s)).toBe(40);
    expect(perStitchingDay([])).toBeNull();
  });

  it('counts a streak ending today or yesterday', () => {
    const s: Session[] = [5, 7, 8, 9].map((d) => ({ start: day(d), end: day(d), stitches: 10 }));
    expect(streakDays(s, day(9, 20))).toBe(3);
    expect(streakDays(s, day(10, 8))).toBe(3); // nothing yet today: streak still alive
    expect(streakDays(s, day(11, 8))).toBe(0);
  });

  it('ignores days that netted zero or less', () => {
    const s: Session[] = [
      { start: day(8), end: day(8), stitches: 10 },
      { start: day(9), end: day(9), stitches: -3 },
    ];
    expect(streakDays(s, day(9, 20))).toBe(1);
  });

  it('counts only days meeting a goal when one is set', () => {
    const s: Session[] = [
      [6, 120],
      [7, 60],
      [8, 150],
      [9, 100],
      [10, 40],
    ].map(([d, n]) => ({ start: day(d), end: day(d), stitches: n }));
    expect(streakDays(s, day(10, 20), undefined, 100)).toBe(2); // today short of the goal: streak from yesterday
    expect(streakDays(s, day(9, 20), undefined, 100)).toBe(2);
    expect(streakDays(s, day(10, 20), undefined, 0)).toBe(5);
  });
});
