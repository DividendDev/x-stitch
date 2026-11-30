import type { RasterImage } from './raster';

/** Photo adjustments applied before conversion. All 0 = unchanged. */
export interface Adjust {
  /** −1 … 1: darker … lighter. */
  brightness: number;
  /** −1 … 1: flatter … punchier. */
  contrast: number;
  /** −1 … 1: grey … vivid. */
  saturation: number;
  /** −1 … 1: darker mid-tones … lighter mid-tones (shadows/highlights kept). */
  gamma: number;
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, gamma: 0 };

export function isIdentity(a: Adjust | undefined): boolean {
  return !a || (!a.brightness && !a.contrast && !a.saturation && !a.gamma);
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * Apply brightness, contrast and gamma per channel (one lookup table) then
 * saturation around Rec. 709 luma. Alpha is kept. Returns a new image.
 */
export function adjustImage(img: RasterImage, a: Adjust): RasterImage {
  const out = new Uint8ClampedArray(img.data.length);
  if (isIdentity(a)) {
    out.set(img.data);
    return { width: img.width, height: img.height, data: out };
  }
  const exp = Math.pow(2, -a.gamma * 1.5); // gamma +1 → exponent 0.35 (lighter mids)
  const k = Math.tan(((Math.max(-0.99, Math.min(0.99, a.contrast)) + 1) * Math.PI) / 4); // 0 → 1
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let x = Math.pow(v / 255, exp);
    x = (x - 0.5) * k + 0.5 + a.brightness * 0.5;
    lut[v] = clamp(x * 255);
  }
  const s = 1 + Math.max(-1, Math.min(1, a.saturation));
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = lut[d[i]];
    const g = lut[d[i + 1]];
    const b = lut[d[i + 2]];
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    out[i] = clamp(y + (r - y) * s);
    out[i + 1] = clamp(y + (g - y) * s);
    out[i + 2] = clamp(y + (b - y) * s);
    out[i + 3] = d[i + 3];
  }
  return { width: img.width, height: img.height, data: out };
}
