/**
 * Serpentine Floyd–Steinberg error diffusion in Lab.
 * `nearest` maps a Lab colour to a palette index; `paletteLab` holds 3 values per entry.
 */
export function ditherFloydSteinberg(
  lab: Float32Array,
  width: number,
  height: number,
  paletteLab: Float64Array,
  nearest: (L: number, a: number, b: number) => number,
): Uint16Array {
  const work = new Float32Array(lab);
  const out = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    const ltr = y % 2 === 0;
    for (let i = 0; i < width; i++) {
      const x = ltr ? i : width - 1 - i;
      const p = y * width + x;
      const L = clamp(work[p * 3], 0, 100);
      const A = clamp(work[p * 3 + 1], -128, 128);
      const B = clamp(work[p * 3 + 2], -128, 128);
      const idx = nearest(L, A, B);
      out[p] = idx;
      const eL = L - paletteLab[idx * 3];
      const eA = A - paletteLab[idx * 3 + 1];
      const eB = B - paletteLab[idx * 3 + 2];
      const dir = ltr ? 1 : -1;
      spread(work, width, height, x + dir, y, eL, eA, eB, 7 / 16);
      spread(work, width, height, x - dir, y + 1, eL, eA, eB, 3 / 16);
      spread(work, width, height, x, y + 1, eL, eA, eB, 5 / 16);
      spread(work, width, height, x + dir, y + 1, eL, eA, eB, 1 / 16);
    }
  }
  return out;
}

function spread(
  work: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
  eL: number,
  eA: number,
  eB: number,
  f: number,
) {
  if (x < 0 || x >= w || y >= h) return;
  const q = (y * w + x) * 3;
  work[q] += eL * f;
  work[q + 1] += eA * f;
  work[q + 2] += eB * f;
}

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}
