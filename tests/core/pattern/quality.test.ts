import { describe, expect, it } from 'vitest';
import { EMPTY, type RGBTuple } from '../../../src/core/pattern/model';
import {
  checkQuality,
  colourMask,
  countLoneStitches,
  loneStitchMask,
} from '../../../src/core/pattern/quality';

const grid = (rows: string[]) => {
  const width = rows[0].length;
  const cells = Uint16Array.from(rows.join('').split(''), (ch) =>
    ch === '.' ? EMPTY : Number(ch),
  );
  return { width, height: rows.length, cells };
};

const pal = (...rgb: RGBTuple[]) => rgb.map((c) => ({ rgb: c }));
const DISTINCT = pal([0, 0, 0], [255, 255, 255], [220, 30, 40], [30, 90, 200], [40, 160, 60]);

describe('stitchability check', () => {
  it('counts stitches with no same-colour neighbour, diagonals included', () => {
    const g = grid(['00.1', '0..2', '...2']);
    // 0s touch, 2s touch; the 1 is alone (fabric does not count as company).
    expect(countLoneStitches(g.cells, g.width, g.height)).toBe(1);
    const diag = grid(['0.', '.0']);
    expect(countLoneStitches(diag.cells, diag.width, diag.height)).toBe(0);
  });

  it('marks the cells behind each problem', () => {
    const g = grid(['00.1', '0..2', '...2']);
    expect([...loneStitchMask(g.cells, g.width, g.height)]).toEqual([
      0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect([...colourMask(g.cells, [2, 1])]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('passes a clean pattern', () => {
    const g = grid(
      Array.from({ length: 20 }, (_, y) => (y < 10 ? '0'.repeat(20) : '1'.repeat(20))),
    );
    const r = checkQuality({ ...g, palette: DISTINCT, source: { width: 400, height: 400 } });
    expect(r.level).toBe('ok');
    expect(r.issues).toEqual([]);
    expect(r.stitches).toBe(400);
  });

  it('flags confetti, worse as it grows', () => {
    // Four colours in a 2×2 tile: no stitch has a same-colour neighbour.
    const tile = (y: number) =>
      Array.from({ length: 20 }, (_, x) => String((x % 2) + 2 * (y % 2))).join('');
    const noisy = grid(Array.from({ length: 20 }, (_, y) => tile(y)));
    const r = checkQuality({ ...noisy, palette: DISTINCT });
    expect(r.lonePct).toBe(1);
    expect(r.issues[0]).toMatchObject({ id: 'confetti', level: 'bad' });
    expect(r.level).toBe('bad');

    // Every third cell in each direction is a lone stitch: 49 of 400, about 12%.
    const rows = Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) =>
        x % 3 === 0 && y % 3 === 0 ? String(1 + ((x + y) % 4)) : '0',
      ).join(''),
    );
    const w = checkQuality({ ...grid(rows), palette: DISTINCT });
    expect(w.lonePct).toBeCloseTo(49 / 400);
    expect(w.issues.find((i) => i.id === 'confetti')?.level).toBe('warn');
  });

  it('flags several look-alike colours and colours with almost no stitches', () => {
    const near = pal([100, 100, 100], [101, 101, 101], [102, 102, 102], [103, 103, 103]);
    const g = grid(Array.from({ length: 10 }, (_, y) => String(y % 4).repeat(40)));
    const r = checkQuality({ ...g, palette: near });
    expect(r.similarPairs).toBe(6);
    expect(r.similar).toHaveLength(6);
    // Closest first: neighbours one step apart before those three apart.
    expect(r.similar[0].dE).toBeLessThanOrEqual(r.similar[5].dE);
    expect(r.similar[5]).toMatchObject({ a: 0, b: 3 });
    expect(r.issues.map((i) => i.id)).toEqual(['similar']);

    const rare = grid([
      '0'.repeat(30),
      '0'.repeat(30),
      '0'.repeat(27) + '123',
      '0'.repeat(27) + '123',
    ]);
    const rr = checkQuality({ ...rare, palette: DISTINCT });
    expect(rr.rareColours).toBe(3);
    expect(rr.rare).toEqual([1, 2, 3]);
    expect(rr.issues.find((i) => i.id === 'rare')).toBeTruthy();
  });

  it('flags a picture with fewer pixels than the pattern has stitches', () => {
    const g = grid(['00', '00']);
    expect(
      checkQuality({ ...g, palette: DISTINCT, source: { width: 2, height: 2 } }).issues,
    ).toEqual([]);
    const w = checkQuality({ ...g, palette: DISTINCT, source: { width: 1.6, height: 4 } });
    expect(w.issues[0]).toMatchObject({ id: 'upscaled', level: 'warn' });
    const b = checkQuality({ ...g, palette: DISTINCT, source: { width: 1, height: 1 } });
    expect(b.issues[0]).toMatchObject({ id: 'upscaled', level: 'bad' });
  });
});
