import { describe, expect, it } from 'vitest';
import { skeinsNeeded, threadMetres } from '../../../src/core/pattern/stats';
import { SESSION_LEAD_MS, type Session } from '../../../src/core/stats/sessions';
import { libraryStats, patternStats } from '../../../src/core/stats/stats';

const MIN = 60_000;
const HOUR = 60 * MIN;
const day = (d: number, h = 12) => new Date(2026, 10, d, h).getTime();
const hourLong = (start: number, stitches: number): Session => ({
  start,
  end: start + HOUR - SESSION_LEAD_MS,
  stitches,
});

describe('patternStats', () => {
  const base = {
    totalByColour: [100, 50, 30, 0, 20],
    doneByColour: [100, 10, 0, 0, 0],
    fabricCount: 14,
  };

  it('counts stitches and colours', () => {
    const s = patternStats({ ...base, sessions: [] }, day(20));
    expect(s.stitches).toEqual({ total: 200, done: 110, remaining: 90, percent: 55 });
    // The empty palette slot is not a colour to stitch.
    expect(s.colours).toEqual({ total: 4, complete: 1, started: 1, untouched: 2, remaining: 3 });
  });

  it('derives thread from the skein formula', () => {
    const s = patternStats({ ...base, sessions: [] }, day(20));
    expect(s.skeins.total).toBeCloseTo(skeinsNeeded(200, 14));
    expect(s.skeins.used + s.skeins.remaining).toBeCloseTo(s.skeins.total);
    expect(s.metres.total).toBeCloseTo(threadMetres(200, 14));
    expect(s.metres.remaining).toBeCloseTo(threadMetres(90, 14));
  });

  it('has no pace or ETA without history', () => {
    const s = patternStats({ ...base, sessions: [] }, day(20));
    expect(s.time.perHour).toBeNull();
    expect(s.time.etaMs).toBeNull();
    expect(s.time.firstAt).toBeNull();
    expect(s.days).toHaveLength(14);
  });

  it('estimates ETA from recent pace, falling back to overall', () => {
    const old = hourLong(day(1), 30);
    const recent = hourLong(day(19), 90);
    const s = patternStats({ ...base, sessions: [old, recent] }, day(20));
    expect(s.time.perHour).toBeCloseTo(60);
    expect(s.time.recentPerHour).toBeCloseTo(90);
    expect(s.time.etaMs).toBeCloseTo(HOUR); // 90 remaining at 90/h
    expect(s.time.sessions).toBe(2);
    expect(s.time.firstAt).toBe(old.start);
    expect(s.time.perDay).toBe(60);
    expect(s.time.etaDays).toBe(2);

    const onlyOld = patternStats({ ...base, sessions: [old] }, day(20));
    expect(onlyOld.time.recentPerHour).toBeNull();
    expect(onlyOld.time.etaMs).toBeCloseTo(3 * HOUR);
  });

  it("reports today's stitches", () => {
    const s = patternStats({ ...base, sessions: [hourLong(day(20, 9), 42)] }, day(20, 18));
    expect(s.time.today).toBe(42);
  });

  it('has no ETA once finished', () => {
    const s = patternStats(
      { totalByColour: [5], doneByColour: [5], fabricCount: 14, sessions: [hourLong(day(19), 5)] },
      day(20),
    );
    expect(s.stitches.remaining).toBe(0);
    expect(s.time.etaMs).toBeNull();
  });
});

describe('libraryStats', () => {
  it('aggregates across patterns', () => {
    const s = libraryStats(
      {
        patterns: [
          { total: 100, done: 100, sessions: [hourLong(day(10), 100)] },
          { total: 100, done: 40, sessions: [hourLong(day(19), 30), hourLong(day(20, 8), 10)] },
          { total: 50, done: 0, sessions: [] },
        ],
      },
      day(20, 20),
    );
    expect(s.patterns).toEqual({ total: 3, finished: 1, inProgress: 1, notStarted: 1 });
    expect(s.stitches).toEqual({ done: 140, thisWeek: 40, today: 10 });
    expect(s.time.sessions).toBe(3);
    expect(s.time.perHour).toBeCloseTo(140 / 3);
    expect(s.streak).toBe(2);
    expect(s.best).toEqual({ day: '2026-11-10', stitches: 100 });
    expect(s.goal).toBeNull();
  });

  it('reports progress against a daily goal', () => {
    const input = {
      patterns: [
        {
          total: 500,
          done: 0,
          sessions: [hourLong(day(18), 120), hourLong(day(19), 30), hourLong(day(20, 8), 60)],
        },
      ],
    };
    const s = libraryStats(input, day(20, 20), 14, 50);
    expect(s.goal).toEqual({ target: 50, today: 60, daysMet: 2 });
    expect(s.streak).toBe(1);
  });
});
