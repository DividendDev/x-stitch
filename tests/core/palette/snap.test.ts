import { describe, expect, it } from 'vitest';
import { ciede2000 } from '../../../src/core/color/ciede2000';
import { rgbToLab } from '../../../src/core/color/convert';
import { nearestThread, PaletteMatcher, threadsByDistance } from '../../../src/core/palette/snap';
import { DMC } from '../../../src/core/palette/threads';
import { mulberry32 } from '../../../src/core/quantize/rng';

describe('palette snapping', () => {
  it('snaps exact thread colours to themselves', () => {
    for (const t of DMC) {
      const { index, distance } = nearestThread(...t.lab, DMC);
      expect(distance).toBeCloseTo(0, 6);
      // Duplicate RGB entries exist (e.g. same shade under two codes); colour must match.
      expect(DMC[index].rgb).toEqual(t.rgb);
    }
  });

  it('snaps pure black and white to the expected DMC threads', () => {
    expect(DMC[nearestThread(...rgbToLab(0, 0, 0), DMC).index].code).toBe('310');
    expect(DMC[nearestThread(...rgbToLab(255, 255, 255), DMC).index].code).toBe('B5200');
  });

  it('returns the CIEDE2000 minimum over all threads', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 50; i++) {
      const lab = rgbToLab(rand() * 255, rand() * 255, rand() * 255);
      const { index, distance } = nearestThread(...lab, DMC);
      for (const t of DMC) expect(ciede2000(...lab, ...t.lab)).toBeGreaterThanOrEqual(distance);
      expect(DMC[index]).toBeDefined();
    }
  });

  it('PaletteMatcher is exact for palettes no larger than the prefilter', () => {
    const rand = mulberry32(11);
    const small = DMC.slice(100, 110);
    const matcher = new PaletteMatcher(small.map((t) => t.lab));
    for (let i = 0; i < 500; i++) {
      const lab = rgbToLab(rand() * 255, rand() * 255, rand() * 255);
      expect(matcher.nearest(...lab)).toBe(nearestThread(...lab, small).index);
    }
  });

  it('sorts threads by distance', () => {
    const sorted = threadsByDistance(...rgbToLab(200, 30, 40), DMC);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i].distance).toBeGreaterThanOrEqual(sorted[i - 1].distance);
  });

  it('PaletteMatcher agrees with exhaustive CIEDE2000 search on random colours', () => {
    let agree = 0;
    let n = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const rand = mulberry32(seed);
      const palette = Array.from({ length: 40 }, () => DMC[Math.floor(rand() * DMC.length)]);
      const unique = [...new Map(palette.map((t) => [t.code, t])).values()];
      const matcher = new PaletteMatcher(unique.map((t) => t.lab));
      for (let i = 0; i < 1000; i++) {
        const lab = rgbToLab(rand() * 255, rand() * 255, rand() * 255);
        n++;
        if (matcher.nearest(...lab) === nearestThread(...lab, unique).index) agree++;
      }
    }
    expect(agree / n).toBeGreaterThan(0.998);
  });

  it('PaletteMatcher is near-exact for colours close to the palette (image pixels)', () => {
    const rand = mulberry32(3);
    const palette = Array.from({ length: 40 }, () => DMC[Math.floor(rand() * DMC.length)]);
    const unique = [...new Map(palette.map((t) => [t.code, t])).values()];
    const matcher = new PaletteMatcher(unique.map((t) => t.lab));
    for (let i = 0; i < 5000; i++) {
      const base = unique[Math.floor(rand() * unique.length)].lab;
      const lab = [
        base[0] + (rand() - 0.5) * 12,
        base[1] + (rand() - 0.5) * 12,
        base[2] + (rand() - 0.5) * 12,
      ] as const;
      const exact = nearestThread(...lab, unique).index;
      const fast = matcher.nearest(...lab);
      if (exact !== fast) {
        const gap =
          ciede2000(...lab, ...unique[fast].lab) - ciede2000(...lab, ...unique[exact].lab);
        expect(gap).toBeLessThan(0.5);
      }
    }
  });
});
