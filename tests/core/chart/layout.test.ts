import { describe, expect, it } from 'vitest';
import { paginate } from '../../../src/core/chart/layout';

describe('paginate', () => {
  it('fits a small chart on one page', () => {
    const r = paginate(40, 30, 60, 80, 3);
    expect(r.pages).toEqual([{ index: 0, col: 0, row: 0, x0: 0, y0: 0, x1: 40, y1: 30 }]);
  });

  it('tiles with overlap and covers every cell', () => {
    const W = 200;
    const H = 170;
    const r = paginate(W, H, 60, 80, 3);
    expect(r.cols).toBe(4);
    expect(r.rows).toBe(3);
    const covered = new Uint8Array(W * H);
    for (const p of r.pages) {
      expect(p.x1 - p.x0).toBeLessThanOrEqual(60);
      expect(p.y1 - p.y0).toBeLessThanOrEqual(80);
      for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) covered[y * W + x] = 1;
    }
    expect(covered.every((v) => v === 1)).toBe(true);
    // neighbours share exactly `overlap` columns
    expect(r.pages[0].x1 - r.pages[1].x0).toBe(3);
  });

  it('balances page spans instead of leaving a sliver page', () => {
    const r = paginate(120, 90, 60, 84, 2);
    expect(r.cols).toBe(3);
    expect(r.rows).toBe(2);
    expect(r.pages.slice(0, 3).map((p) => [p.x0, p.x1])).toEqual([
      [0, 42],
      [40, 82],
      [80, 120],
    ]);
    expect([r.pages[0].y1, r.pages[3].y0, r.pages[3].y1]).toEqual([46, 44, 90]);
  });

  it('never exceeds the page size and always reaches the edge', () => {
    for (let w = 1; w <= 400; w += 7) {
      const r = paginate(w, w, 60, 84, 2);
      for (const p of r.pages) {
        expect(p.x1 - p.x0).toBeLessThanOrEqual(60);
        expect(p.y1 - p.y0).toBeLessThanOrEqual(84);
        if (r.cols > 1) expect(p.x1 - p.x0).toBeGreaterThan(30);
      }
      expect(Math.max(...r.pages.map((p) => p.x1))).toBe(w);
      expect(Math.max(...r.pages.map((p) => p.y1))).toBe(w);
    }
  });

  it('rejects overlap ≥ page size', () => {
    expect(() => paginate(10, 10, 3, 5, 3)).toThrow();
  });
});
