import { describe, expect, it } from 'vitest';
import { EMPTY, type PaletteEntry } from '../../../src/core/pattern/model';
import { skeinsToBuy } from '../../../src/core/pattern/stats';
import { estimatePattern, hourADayText, hoursText } from '../../../src/core/stats/estimate';

const entry = (code: string, extra: Partial<PaletteEntry> = {}): PaletteEntry => ({
  thread: { brand: 'DMC', code },
  name: `Thread ${code}`,
  rgb: [10, 20, 30],
  symbol: code,
  ...extra,
});

const chart = (cells: number[], palette: PaletteEntry[]) => ({
  palette,
  cells: Uint16Array.from(cells),
  fabricCount: 14,
});

describe('pattern estimate', () => {
  it('prices every skein as bought new and times full crosses', () => {
    const cells = [...new Array(3000).fill(0), ...new Array(200).fill(1), EMPTY, EMPTY];
    const e = estimatePattern(chart(cells, [entry('310'), entry('321')]), {
      skeinPrice: 1.25,
      stitchesPerHour: 100,
    });
    const skeins = skeinsToBuy(3000, 14) + skeinsToBuy(200, 14);
    expect(e.threads).toBe(2);
    expect(e.skeins).toBe(skeins);
    expect(e.cost).toBeCloseTo(skeins * 1.25);
    expect(e.crosses).toBe(3200);
    expect(e.hours).toBeCloseTo(32);
  });

  it('counts both threads of a blend and the time of smaller stitches', () => {
    const blend = entry('310', {
      blend: { thread: { brand: 'DMC', code: '317' }, name: 'Grey', rgb: [90, 90, 90] },
    });
    const e = estimatePattern(
      {
        ...chart([0, 0, 0, 0], [blend]),
        partials: [{ x: 0, y: 0, palette: 0, kind: 'half', dir: '/' }],
        backstitches: [{ x1: 0, y1: 0, x2: 4, y2: 0, palette: 0 }],
        knots: [{ x: 1, y: 1, palette: 0 }],
      },
      { skeinPrice: 1, stitchesPerHour: 10 },
    );
    expect(e.threads).toBe(2);
    expect(e.skeins).toBe(2);
    // 4 crosses + 0.6 part + 4 cells × 0.5 line + 1.5 knot.
    expect(e.work).toBeCloseTo(8.1);
    expect(e.hours).toBeCloseTo(0.81);
  });

  it('describes the time in words', () => {
    expect(hoursText(0.4)).toBe('under an hour');
    expect(hoursText(3.3)).toBe('about 3.5 hours');
    expect(hoursText(1)).toBe('about 1 hour');
    expect(hoursText(62.6)).toBe('about 63 hours');
    expect(hourADayText(5)).toBe('5 days');
    expect(hourADayText(40)).toBe('6 weeks');
    expect(hourADayText(200)).toBe('7 months');
    expect(hourADayText(1000)).toBe('2.7 years');
  });
});
