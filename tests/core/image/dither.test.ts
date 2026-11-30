import { describe, expect, it } from 'vitest';
import { ditherFloydSteinberg } from '../../../src/core/image/dither';

describe('Floyd–Steinberg', () => {
  const palette = Float64Array.from([0, 0, 0, 100, 0, 0]);
  const nearest = (L: number) => (L < 50 ? 0 : 1);

  it('maps exact palette colours unchanged', () => {
    const lab = Float32Array.from([0, 0, 0, 100, 0, 0, 0, 0, 0, 100, 0, 0]);
    expect(Array.from(ditherFloydSteinberg(lab, 2, 2, palette, nearest))).toEqual([0, 1, 0, 1]);
  });

  it('preserves average lightness of a mid grey', () => {
    const w = 32;
    const h = 32;
    const lab = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) lab[i * 3] = 25;
    const out = ditherFloydSteinberg(lab, w, h, palette, nearest);
    const light = out.reduce((s, v) => s + v, 0) / (w * h);
    expect(light).toBeGreaterThan(0.2);
    expect(light).toBeLessThan(0.3);
  });
});
