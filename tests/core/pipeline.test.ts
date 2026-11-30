import { describe, expect, it } from 'vitest';
import { convertImage, heightForWidth } from '../../src/core/pipeline';
import { DMC } from '../../src/core/palette/threads';
import { mulberry32 } from '../../src/core/quantize/rng';

function quadrants(w: number, h: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  const colours = [
    [0, 0, 0],
    [255, 255, 255],
    [199, 43, 59],
    [19, 71, 125],
  ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = (y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1);
      data.set([...colours[q], 255], (y * w + x) * 4);
    }
  return { width: w, height: h, data };
}

function noise(w: number, h: number, seed: number) {
  const rand = mulberry32(seed);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    data.set([(x * 255) / w + rand() * 40, rand() * 255, 128 + rand() * 60, 255], i * 4);
  }
  return { width: w, height: h, data };
}

const base = { maxColours: 8, dither: false, confetti: 0, seed: 1 };

describe('convertImage', () => {
  it('maps flat regions to the expected DMC threads', () => {
    const r = convertImage(quadrants(40, 40), { ...base, width: 20, height: 20 });
    expect(r.palette.map((p) => p.thread.code).sort()).toEqual(
      ['310', '321', '797', 'B5200'].sort(),
    );
    expect(r.counts).toEqual([100, 100, 100, 100]);
    const at = (x: number, y: number) => r.palette[r.cells[y * 20 + x]].thread.code;
    expect(at(2, 2)).toBe('310');
    expect(at(17, 2)).toBe('B5200');
    expect(at(2, 17)).toBe('321');
    expect(at(17, 17)).toBe('797');
  });

  it('respects the colour limit and orders palette by usage', () => {
    const r = convertImage(noise(80, 60, 3), { ...base, width: 40, height: 30, maxColours: 6 });
    expect(r.palette.length).toBeLessThanOrEqual(6);
    expect(r.cells.length).toBe(1200);
    for (let i = 1; i < r.counts.length; i++)
      expect(r.counts[i]).toBeLessThanOrEqual(r.counts[i - 1]);
    expect(r.counts.reduce((a, b) => a + b, 0)).toBe(1200);
    expect(new Set(r.palette.map((p) => p.symbol)).size).toBe(r.palette.length);
  });

  it('is deterministic for a seed (with dithering and cleanup)', () => {
    const s = { ...base, width: 30, height: 30, dither: true, confetti: 2, maxColours: 10 };
    const a = convertImage(noise(60, 60, 5), s);
    const b = convertImage(noise(60, 60, 5), s);
    expect(a.cells).toEqual(b.cells);
    expect(a.palette).toEqual(b.palette);
  });

  it('confetti cleanup reduces isolated stitches', () => {
    const img = noise(60, 60, 9);
    const s = { ...base, width: 40, height: 40, maxColours: 12 };
    const isolated = (cells: Uint16Array) => {
      let n = 0;
      for (let y = 0; y < 40; y++)
        for (let x = 0; x < 40; x++) {
          let same = 0;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              if (!dx && !dy) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (
                nx >= 0 &&
                ny >= 0 &&
                nx < 40 &&
                ny < 40 &&
                cells[ny * 40 + nx] === cells[y * 40 + x]
              )
                same++;
            }
          if (same === 0) n++;
        }
      return n;
    };
    const raw = convertImage(img, s);
    const clean = convertImage(img, { ...s, confetti: 1 });
    expect(isolated(raw.cells)).toBeGreaterThan(0);
    expect(isolated(clean.cells)).toBe(0);
  });

  it('uses only threads from the provided set', () => {
    const subset = DMC.filter((t) => ['310', 'B5200'].includes(t.code));
    const r = convertImage(quadrants(10, 10), { ...base, width: 10, height: 10 }, subset);
    for (const p of r.palette) expect(['310', 'B5200']).toContain(p.thread.code);
  });

  it('derives height from aspect ratio', () => {
    expect(heightForWidth(100, 400, 300)).toBe(75);
    expect(heightForWidth(1, 1000, 10)).toBe(1);
  });
});
