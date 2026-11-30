import { describe, expect, it } from 'vitest';
import {
  labToRgb,
  linearRgbToLab,
  linearToSrgb,
  rgbToHex,
  rgbToLab,
  srgbToLinear,
} from '../../../src/core/color/convert';

const close = (a: readonly number[], b: readonly number[], digits = 2) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));

describe('colour conversion', () => {
  it('converts sRGB reference colours to Lab (D65)', () => {
    close(rgbToLab(255, 255, 255), [100, 0, 0]);
    close(rgbToLab(0, 0, 0), [0, 0, 0]);
    close(rgbToLab(255, 0, 0), [53.24, 80.09, 67.2], 1);
    close(rgbToLab(0, 255, 0), [87.73, -86.18, 83.18], 1);
    close(rgbToLab(0, 0, 255), [32.3, 79.19, -107.86], 1);
    close(rgbToLab(128, 128, 128), [53.59, 0, 0], 1);
  });

  it('round-trips every grey and a spread of colours through Lab', () => {
    for (let v = 0; v < 256; v++) expect(labToRgb(...rgbToLab(v, v, v))).toEqual([v, v, v]);
    for (let r = 0; r < 256; r += 51)
      for (let g = 0; g < 256; g += 51)
        for (let b = 0; b < 256; b += 51) expect(labToRgb(...rgbToLab(r, g, b))).toEqual([r, g, b]);
  });

  it('linearises and re-encodes sRGB', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(255)).toBeCloseTo(1, 10);
    expect(srgbToLinear(10)).toBeCloseTo(10 / 255 / 12.92, 10);
    for (let v = 0; v < 256; v++) expect(Math.round(linearToSrgb(srgbToLinear(v)))).toBe(v);
  });

  it('linearRgbToLab agrees with rgbToLab', () => {
    close(
      linearRgbToLab(srgbToLinear(200), srgbToLinear(30), srgbToLinear(90)),
      rgbToLab(200, 30, 90),
      8,
    );
  });

  it('formats hex', () => {
    expect(rgbToHex([255, 8, 0])).toBe('#ff0800');
  });
});
