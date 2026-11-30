import { describe, expect, it } from 'vitest';
import { EMPTY } from '../../../src/core/pattern/model';
import {
  countByColour,
  finishedSizeCm,
  skeinsNeeded,
  skeinsToBuy,
  stitchCount,
} from '../../../src/core/pattern/stats';

describe('pattern stats', () => {
  it('counts stitches', () => {
    const cells = Uint16Array.from([0, 1, 1, EMPTY, 2, 1]);
    expect(Array.from(countByColour(cells, 3))).toEqual([1, 3, 1]);
    expect(stitchCount(cells)).toBe(5);
  });

  it('computes finished size', () => {
    const s = finishedSizeCm(140, 70, 14);
    expect(s.width).toBeCloseTo(25.4, 6);
    expect(s.height).toBeCloseTo(12.7, 6);
  });

  it('estimates skeins', () => {
    // 14-count, 2 strands: ~0.181 cm cell → ~1.05 cm per stitch incl. waste; 2400 cm usable per skein.
    const perSkein = 1 / skeinsNeeded(1, 14);
    expect(perSkein).toBeGreaterThan(2000);
    expect(perSkein).toBeLessThan(2600);
    expect(skeinsNeeded(1000, 11)).toBeGreaterThan(skeinsNeeded(1000, 18));
    expect(skeinsNeeded(1000, 14, 1)).toBeLessThan(skeinsNeeded(1000, 14, 2));
    expect(skeinsToBuy(0, 14)).toBe(0);
    expect(skeinsToBuy(1, 14)).toBe(1);
    expect(skeinsToBuy(5000, 14)).toBe(Math.ceil(skeinsNeeded(5000, 14)));
  });
});
