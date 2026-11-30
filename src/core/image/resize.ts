import { srgbToLinear } from '../color/convert';
import type { RasterImage } from './raster';

interface Taps {
  start: Int32Array;
  count: Int32Array;
  weights: Float32Array; // flattened, `maxTaps` per destination index
  maxTaps: number;
}

/** Box-filter taps mapping `src` samples onto `dst` samples with exact fractional coverage. */
function boxTaps(src: number, dst: number): Taps {
  const scale = src / dst;
  const maxTaps = Math.ceil(scale) + 1;
  const start = new Int32Array(dst);
  const count = new Int32Array(dst);
  const weights = new Float32Array(dst * maxTaps);
  for (let d = 0; d < dst; d++) {
    const x0 = d * scale;
    const x1 = Math.min(src, (d + 1) * scale);
    const s0 = Math.floor(x0);
    const s1 = Math.min(src, Math.ceil(x1));
    start[d] = s0;
    let total = 0;
    let c = 0;
    for (let s = s0; s < s1; s++) {
      const w = Math.min(x1, s + 1) - Math.max(x0, s);
      if (w <= 0) continue;
      weights[d * maxTaps + (s - s0)] = w;
      total += w;
      c = s - s0 + 1;
    }
    count[d] = c;
    for (let j = 0; j < c; j++) weights[d * maxTaps + j] /= total;
  }
  return { start, count, weights, maxTaps };
}

/**
 * Area-average resize in linear light with alpha composited over white.
 * Returns linear RGB floats (0–1), 3 per pixel.
 */
export function resizeAreaAverage(img: RasterImage, width: number, height: number): Float32Array {
  const { width: sw, height: sh, data } = img;
  if (width < 1 || height < 1) throw new Error('resize: bad target size');

  // Premultiplied linear RGBA source.
  const lin = new Float32Array(sw * sh * 4);
  for (let i = 0, n = sw * sh; i < n; i++) {
    const a = data[i * 4 + 3] / 255;
    lin[i * 4] = srgbToLinear(data[i * 4]) * a;
    lin[i * 4 + 1] = srgbToLinear(data[i * 4 + 1]) * a;
    lin[i * 4 + 2] = srgbToLinear(data[i * 4 + 2]) * a;
    lin[i * 4 + 3] = a;
  }

  const hx = boxTaps(sw, width);
  const tmp = new Float32Array(width * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      const s0 = hx.start[x];
      for (let j = 0; j < hx.count[x]; j++) {
        const w = hx.weights[x * hx.maxTaps + j];
        const si = (y * sw + s0 + j) * 4;
        r += lin[si] * w;
        g += lin[si + 1] * w;
        b += lin[si + 2] * w;
        a += lin[si + 3] * w;
      }
      const ti = (y * width + x) * 4;
      tmp[ti] = r;
      tmp[ti + 1] = g;
      tmp[ti + 2] = b;
      tmp[ti + 3] = a;
    }
  }

  const vy = boxTaps(sh, height);
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const s0 = vy.start[y];
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < vy.count[y]; j++) {
        const w = vy.weights[y * vy.maxTaps + j];
        const si = ((s0 + j) * width + x) * 4;
        r += tmp[si] * w;
        g += tmp[si + 1] * w;
        b += tmp[si + 2] * w;
        a += tmp[si + 3] * w;
      }
      const bg = 1 - a;
      const oi = (y * width + x) * 3;
      out[oi] = r + bg;
      out[oi + 1] = g + bg;
      out[oi + 2] = b + bg;
    }
  }
  return out;
}
