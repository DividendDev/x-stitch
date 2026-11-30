import { ciede2000 } from '../color/ciede2000';
import { deltaE76Sq } from '../color/convert';
import type { Thread } from './threads';

/** Exact nearest thread by CIEDE2000 over the whole set. */
export function nearestThread(
  L: number,
  a: number,
  b: number,
  threads: readonly Thread[],
): { index: number; distance: number } {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < threads.length; i++) {
    const t = threads[i].lab;
    const d = ciede2000(L, a, b, t[0], t[1], t[2]);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, distance: bestD };
}

/** Threads sorted by CIEDE2000 distance from a colour (for pickers). */
export function threadsByDistance(L: number, a: number, b: number, threads: readonly Thread[]) {
  return threads
    .map((t) => ({ thread: t, distance: ciede2000(L, a, b, t.lab[0], t.lab[1], t.lab[2]) }))
    .sort((x, y) => x.distance - y.distance);
}

/**
 * Fast nearest-colour lookup against a small palette (the threads chosen for a
 * pattern). Pre-filters the K closest by CIE76, then picks the CIEDE2000
 * minimum among them. With K = 20, on random sRGB colours against random
 * 40-thread palettes, this agrees with the exhaustive CIEDE2000 search 99.95%
 * of the time (worst gap seen 2.6 ΔE00, for colours far from every thread).
 * Image pixels lie close to their own k-means palette, where it agrees
 * essentially always. Palettes of ≤ K entries are searched exactly.
 */
export class PaletteMatcher {
  private readonly labs: Float64Array;
  private readonly n: number;
  private readonly k: number;
  private readonly candIdx: Int32Array;
  private readonly candD: Float64Array;

  constructor(labs: readonly (readonly [number, number, number])[], prefilter = 20) {
    this.n = labs.length;
    this.labs = new Float64Array(this.n * 3);
    labs.forEach((l, i) => this.labs.set(l, i * 3));
    this.k = Math.min(prefilter, this.n);
    this.candIdx = new Int32Array(this.k);
    this.candD = new Float64Array(this.k);
  }

  nearest(L: number, a: number, b: number): number {
    const { labs, n, k, candIdx, candD } = this;
    if (n === 1) return 0;
    candD.fill(Infinity);
    candIdx.fill(-1);
    for (let i = 0; i < n; i++) {
      const d = deltaE76Sq(L, a, b, labs[i * 3], labs[i * 3 + 1], labs[i * 3 + 2]);
      if (d >= candD[k - 1]) continue;
      let j = k - 1;
      while (j > 0 && candD[j - 1] > d) {
        candD[j] = candD[j - 1];
        candIdx[j] = candIdx[j - 1];
        j--;
      }
      candD[j] = d;
      candIdx[j] = i;
    }
    let best = candIdx[0];
    let bestD = Infinity;
    for (let j = 0; j < k; j++) {
      const i = candIdx[j];
      if (i < 0) break;
      const d = ciede2000(L, a, b, labs[i * 3], labs[i * 3 + 1], labs[i * 3 + 2]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }
}
