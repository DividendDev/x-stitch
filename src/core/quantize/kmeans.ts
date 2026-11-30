import { mulberry32 } from './rng';

export interface KMeansResult {
  /** k*3 centroid coordinates. */
  centroids: Float64Array;
  /** Cluster index per input point. */
  assignments: Uint16Array;
  k: number;
  iterations: number;
}

/**
 * Weighted k-means (Lloyd) with k-means++ seeding on 3-D points.
 * Fully deterministic for a given seed.
 */
export function kmeans(
  points: Float64Array,
  weights: ArrayLike<number>,
  kRequested: number,
  seed: number,
  maxIterations = 30,
): KMeansResult {
  const n = weights.length;
  if (n === 0) throw new Error('kmeans: no points');
  let distinct = 0;
  for (let i = 0; i < n; i++) if (weights[i] > 0) distinct++;
  const k = Math.max(1, Math.min(kRequested, distinct));
  const rand = mulberry32(seed);
  const centroids = new Float64Array(k * 3);
  const minD = new Float64Array(n).fill(Infinity);

  // k-means++ seeding: first centre chosen by weight, subsequent ones by weight·D².
  let first = pickWeighted(weights, n, rand);
  centroids.set(points.subarray(first * 3, first * 3 + 3), 0);
  for (let c = 1; c < k; c++) {
    const cx = centroids[(c - 1) * 3];
    const cy = centroids[(c - 1) * 3 + 1];
    const cz = centroids[(c - 1) * 3 + 2];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const dx = points[i * 3] - cx;
      const dy = points[i * 3 + 1] - cy;
      const dz = points[i * 3 + 2] - cz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < minD[i]) minD[i] = d;
      total += minD[i] * weights[i];
    }
    let next: number;
    if (total <= 0) next = first;
    else {
      let r = rand() * total;
      next = n - 1;
      for (let i = 0; i < n; i++) {
        r -= minD[i] * weights[i];
        if (r <= 0 && weights[i] > 0) {
          next = i;
          break;
        }
      }
    }
    centroids.set(points.subarray(next * 3, next * 3 + 3), c * 3);
    first = next;
  }

  const assignments = new Uint16Array(n);
  const sums = new Float64Array(k * 3);
  const counts = new Float64Array(k);
  let iterations = 0;
  for (let iter = 0; iter < maxIterations; iter++) {
    iterations = iter + 1;
    let changed = 0;
    for (let i = 0; i < n; i++) {
      const px = points[i * 3];
      const py = points[i * 3 + 1];
      const pz = points[i * 3 + 2];
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dx = px - centroids[c * 3];
        const dy = py - centroids[c * 3 + 1];
        const dz = pz - centroids[c * 3 + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assignments[i] !== best || iter === 0) changed++;
      assignments[i] = best;
      minD[i] = bestD;
    }
    if (changed === 0 && iter > 0) break;

    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      const w = weights[i];
      sums[c * 3] += points[i * 3] * w;
      sums[c * 3 + 1] += points[i * 3 + 1] * w;
      sums[c * 3 + 2] += points[i * 3 + 2] * w;
      counts[c] += w;
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        centroids[c * 3] = sums[c * 3] / counts[c];
        centroids[c * 3 + 1] = sums[c * 3 + 1] / counts[c];
        centroids[c * 3 + 2] = sums[c * 3 + 2] / counts[c];
      } else {
        // Empty cluster: move it to the worst-fit point.
        let worst = 0;
        let worstD = -1;
        for (let i = 0; i < n; i++) {
          const d = minD[i] * weights[i];
          if (d > worstD) {
            worstD = d;
            worst = i;
          }
        }
        centroids.set(points.subarray(worst * 3, worst * 3 + 3), c * 3);
        minD[worst] = 0;
      }
    }
  }
  return { centroids, assignments, k, iterations };
}

function pickWeighted(weights: ArrayLike<number>, n: number, rand: () => number): number {
  let total = 0;
  for (let i = 0; i < n; i++) total += weights[i];
  let r = rand() * total;
  for (let i = 0; i < n; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return n - 1;
}
