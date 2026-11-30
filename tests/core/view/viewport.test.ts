import { describe, expect, it } from 'vitest';
import {
  constrain,
  fitTo,
  MAX_SCALE,
  screenToCell,
  visibleCells,
  zoomAt,
} from '../../../src/core/view/viewport';

describe('viewport', () => {
  it('zooms around a fixed screen point', () => {
    const v = { scale: 10, x: 5, y: 7 };
    const z = zoomAt(v, 2, 105, 57);
    expect(z.scale).toBe(20);
    const before = screenToCell(v, 105, 57);
    const after = screenToCell(z, 105, 57);
    expect(after).toEqual(before);
    expect((105 - z.x) / z.scale).toBeCloseTo((105 - v.x) / v.scale, 10);
  });

  it('clamps zoom', () => {
    expect(zoomAt({ scale: 50, x: 0, y: 0 }, 100, 0, 0).scale).toBe(MAX_SCALE);
  });

  it('fits and centres', () => {
    const v = fitTo(100, 50, 1000, 1000, 0);
    expect(v.scale).toBe(10);
    expect(v.x).toBe(0);
    expect(v.y).toBe(250);
  });

  it('computes visible cells and constrains panning', () => {
    const v = { scale: 10, x: -55, y: 0 };
    expect(visibleCells(v, 100, 100, 200, 100)).toEqual({ x0: 5, y0: 0, x1: 26, y1: 10 });
    const lost = constrain({ scale: 10, x: -5000, y: 3000 }, 100, 100, 800, 600, 48);
    expect(lost.x).toBe(48 - 1000);
    expect(lost.y).toBe(600 - 48);
  });
});
