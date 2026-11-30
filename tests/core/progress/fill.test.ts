import { describe, expect, it } from 'vitest';
import { EMPTY } from '../../../src/core/pattern/model';
import { floodRegion } from '../../../src/core/progress/fill';
import { cellsOnLine } from '../../../src/core/progress/line';

describe('floodRegion', () => {
  // 0 0 1
  // 1 0 1
  // 0 1 0   ← bottom-left 0 only touches the top region diagonally
  const cells = Uint16Array.from([0, 0, 1, 1, 0, 1, 0, 1, 0]);

  it('fills the 4-connected same-colour region', () => {
    expect(Array.from(floodRegion(cells, 3, 3, 0, 0))).toEqual([0, 1, 4]);
    expect(Array.from(floodRegion(cells, 3, 3, 2, 0))).toEqual([2, 5]);
    expect(Array.from(floodRegion(cells, 3, 3, 0, 2))).toEqual([6]);
  });

  it('returns nothing for empty cells or out of bounds', () => {
    expect(floodRegion(Uint16Array.from([EMPTY]), 1, 1, 0, 0)).toHaveLength(0);
    expect(floodRegion(cells, 3, 3, 5, 0)).toHaveLength(0);
  });
});

describe('cellsOnLine', () => {
  it('includes both endpoints without gaps', () => {
    expect(cellsOnLine(0, 0, 3, 0)).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]);
    expect(cellsOnLine(2, 2, 2, 2)).toEqual([[2, 2]]);
    const diag = cellsOnLine(0, 0, -3, 3);
    expect(diag).toHaveLength(4);
    expect(diag.at(-1)).toEqual([-3, 3]);
    const steep = cellsOnLine(0, 0, 2, 7);
    for (let i = 1; i < steep.length; i++) {
      expect(Math.abs(steep[i][0] - steep[i - 1][0])).toBeLessThanOrEqual(1);
      expect(Math.abs(steep[i][1] - steep[i - 1][1])).toBeLessThanOrEqual(1);
    }
  });
});
