import { describe, expect, it } from 'vitest';
import { cleanConfetti } from '../../../src/core/image/confetti';
import { EMPTY } from '../../../src/core/pattern/model';

const lab = Float64Array.from([50, 0, 0, 60, 0, 0, 10, 0, 0]);
const grid = (rows: string[]) =>
  Uint16Array.from(
    rows
      .join('')
      .split('')
      .map((c) => (c === '.' ? EMPTY : Number(c))),
  );
const show = (a: Uint16Array, w: number) =>
  Array.from({ length: a.length / w }, (_, y) =>
    Array.from(a.slice(y * w, y * w + w), (v) => (v === EMPTY ? '.' : String(v))).join(''),
  );

describe('cleanConfetti', () => {
  it('threshold 0 is a no-op copy', () => {
    const cells = grid(['000', '010', '000']);
    const out = cleanConfetti(cells, 3, 3, 0, lab);
    expect(out).toEqual(cells);
    expect(out).not.toBe(cells);
  });

  it('reassigns a single isolated stitch to the dominant neighbour', () => {
    const out = cleanConfetti(grid(['00011', '02011', '00011']), 5, 3, 1, lab);
    expect(show(out, 5)).toEqual(['00011', '00011', '00011']);
  });

  it('uses the dominant colour among neighbours', () => {
    // centre 2 has five 0-neighbours and three 1-neighbours
    const out = cleanConfetti(grid(['001', '021', '001']), 3, 3, 1, lab);
    expect(show(out, 3)[1][1]).toBe('0');
  });

  it('removes clusters up to the threshold but keeps larger ones', () => {
    const cells = grid(['000000', '022000', '000000', '000222', '000000']);
    expect(show(cleanConfetti(cells, 6, 5, 2, lab), 6)).toEqual([
      '000000',
      '000000',
      '000000',
      '000222',
      '000000',
    ]);
    expect(show(cleanConfetti(cells, 6, 5, 3, lab), 6)).toEqual([
      '000000',
      '000000',
      '000000',
      '000000',
      '000000',
    ]);
  });

  it('keeps diagonal lines (8-connected) intact', () => {
    const cells = grid(['20000', '02000', '00200', '00020']);
    expect(cleanConfetti(cells, 5, 4, 2, lab)).toEqual(cells);
  });

  it('breaks ties by Lab distance', () => {
    // centre colour 0 (L50): three 1-neighbours (L60) and three 2-neighbours (L10) → choose 1
    const out = cleanConfetti(grid(['11.22', '11022', '11.22']), 5, 3, 1, lab);
    expect(show(out, 5)).toEqual(['11.22', '11122', '11.22']);
  });

  it('leaves empty cells alone', () => {
    const cells = grid(['...', '.0.', '...']);
    expect(cleanConfetti(cells, 3, 3, 1, lab)).toEqual(cells);
  });

  it('is deterministic', () => {
    const cells = grid(['0102', '2010', '0201', '1020']);
    expect(cleanConfetti(cells, 4, 4, 1, lab)).toEqual(cleanConfetti(cells, 4, 4, 1, lab));
  });
});
