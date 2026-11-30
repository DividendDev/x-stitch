import { describe, expect, it } from 'vitest';
import { kmeans } from '../../../src/core/quantize/kmeans';
import { mulberry32 } from '../../../src/core/quantize/rng';

function blobs(seed: number) {
  const rand = mulberry32(seed);
  const centres = [
    [20, 0, 0],
    [60, 40, -30],
    [85, -30, 60],
  ];
  const pts: number[] = [];
  for (const c of centres)
    for (let i = 0; i < 200; i++)
      pts.push(c[0] + rand() * 4 - 2, c[1] + rand() * 4 - 2, c[2] + rand() * 4 - 2);
  return { points: Float64Array.from(pts), weights: new Array(600).fill(1), centres };
}

describe('kmeans', () => {
  it('is deterministic for a seed', () => {
    const { points, weights } = blobs(1);
    const a = kmeans(points, weights, 5, 42);
    const b = kmeans(points, weights, 5, 42);
    expect(Array.from(a.centroids)).toEqual(Array.from(b.centroids));
    expect(Array.from(a.assignments)).toEqual(Array.from(b.assignments));
  });

  it('mulberry32 sequences depend on the seed', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    const c = mulberry32(2);
    const sa = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(sa);
    expect([c(), c(), c()]).not.toEqual(sa);
  });

  it('recovers well-separated clusters', () => {
    const { points, weights, centres } = blobs(2);
    const r = kmeans(points, weights, 3, 9);
    expect(r.k).toBe(3);
    for (const c of centres) {
      const hit = [0, 1, 2].some(
        (k) =>
          Math.hypot(
            r.centroids[k * 3] - c[0],
            r.centroids[k * 3 + 1] - c[1],
            r.centroids[k * 3 + 2] - c[2],
          ) < 1,
      );
      expect(hit).toBe(true);
    }
    // Each blob of 200 points maps to a single cluster.
    for (let b = 0; b < 3; b++) {
      const labels = new Set(Array.from(r.assignments.slice(b * 200, b * 200 + 200)));
      expect(labels.size).toBe(1);
    }
  });

  it('respects weights', () => {
    const points = Float64Array.from([0, 0, 0, 10, 0, 0]);
    const r = kmeans(points, [3, 1], 1, 1);
    expect(r.centroids[0]).toBeCloseTo(2.5, 10);
  });

  it('caps k at the number of distinct points', () => {
    const points = Float64Array.from([1, 2, 3, 4, 5, 6]);
    const r = kmeans(points, [1, 1], 10, 1);
    expect(r.k).toBe(2);
  });
});
