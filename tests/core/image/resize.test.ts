import { describe, expect, it } from 'vitest';
import { srgbToLinear } from '../../../src/core/color/convert';
import { resizeAreaAverage } from '../../../src/core/image/resize';

function solid(w: number, h: number, rgba: number[]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { width: w, height: h, data };
}

describe('resizeAreaAverage', () => {
  it('preserves a solid colour at any size', () => {
    const out = resizeAreaAverage(solid(7, 5, [200, 100, 50, 255]), 3, 2);
    for (let i = 0; i < 6; i++) {
      expect(out[i * 3]).toBeCloseTo(srgbToLinear(200), 5);
      expect(out[i * 3 + 1]).toBeCloseTo(srgbToLinear(100), 5);
      expect(out[i * 3 + 2]).toBeCloseTo(srgbToLinear(50), 5);
    }
  });

  it('averages in linear light with exact fractional coverage', () => {
    // 3 px wide → 2 px: dst0 = px0 + half of px1, dst1 = half of px1 + px2.
    const img = {
      width: 3,
      height: 1,
      data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]),
    };
    const out = resizeAreaAverage(img, 2, 1);
    expect(out[0]).toBeCloseTo(1 / 3, 5);
    expect(out[3]).toBeCloseTo(1 / 3, 5);
  });

  it('composites transparency over white', () => {
    const out = resizeAreaAverage(solid(2, 2, [0, 0, 0, 0]), 1, 1);
    expect(Array.from(out)).toEqual([1, 1, 1]);
  });

  it('upscales by replication', () => {
    const img = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]),
    };
    const out = resizeAreaAverage(img, 4, 1);
    expect([out[0], out[3], out[6], out[9]].map((v) => Math.round(v))).toEqual([0, 0, 1, 1]);
  });
});
