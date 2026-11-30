import { describe, expect, it } from 'vitest';
import { adjustImage, NO_ADJUST } from '../../../src/core/image/adjust';

const img = (px: number[][]) => ({
  width: px.length,
  height: 1,
  data: Uint8ClampedArray.from(px.flatMap((p) => [...p, 255])),
});
const rgb = (d: ArrayLike<number>, i: number) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];

describe('adjustImage', () => {
  const src = img([
    [10, 20, 30],
    [128, 128, 128],
    [200, 60, 40],
  ]);

  it('is the identity at zero and returns a copy', () => {
    const out = adjustImage(src, NO_ADJUST);
    expect(Array.from(out.data)).toEqual(Array.from(src.data));
    expect(out.data).not.toBe(src.data);
  });

  it('removes colour at saturation −1', () => {
    const [r, g, b] = rgb(adjustImage(src, { ...NO_ADJUST, saturation: -1 }).data, 2);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it('brightens and darkens', () => {
    const up = adjustImage(src, { ...NO_ADJUST, brightness: 0.4 }).data;
    const down = adjustImage(src, { ...NO_ADJUST, brightness: -0.4 }).data;
    expect(up[4]).toBeGreaterThan(128);
    expect(down[4]).toBeLessThan(128);
    expect(adjustImage(src, { ...NO_ADJUST, brightness: 1 }).data[4]).toBe(255);
  });

  it('spreads values away from mid-grey with contrast, keeping mid-grey', () => {
    const out = adjustImage(src, { ...NO_ADJUST, contrast: 0.5 }).data;
    expect(Math.abs(out[4] - 128)).toBeLessThanOrEqual(1);
    expect(out[0]).toBeLessThan(10);
    expect(out[8]).toBeGreaterThan(200);
  });

  it('lifts mid-tones with positive gamma and keeps black and white', () => {
    const ends = img([
      [0, 0, 0],
      [255, 255, 255],
    ]);
    const e = adjustImage(ends, { ...NO_ADJUST, gamma: 0.8 }).data;
    expect([e[0], e[4]]).toEqual([0, 255]);
    expect(adjustImage(src, { ...NO_ADJUST, gamma: 0.8 }).data[4]).toBeGreaterThan(128);
  });

  it('keeps alpha', () => {
    const t = { width: 1, height: 1, data: Uint8ClampedArray.from([50, 50, 50, 7]) };
    expect(adjustImage(t, { ...NO_ADJUST, contrast: 0.3 }).data[3]).toBe(7);
  });
});
