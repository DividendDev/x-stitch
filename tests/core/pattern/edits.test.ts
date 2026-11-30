import { describe, expect, it } from 'vitest';
import {
  applyEdits,
  applyOverrides,
  dominantBorderColour,
  emptyOverrides,
  mergeColours,
  paletteKey,
  replaceThread,
  unstitchColour,
  type Chart,
} from '../../../src/core/pattern/edits';
import { EMPTY, type PaletteEntry } from '../../../src/core/pattern/model';

const entry = (code: string, symbol: string): PaletteEntry => ({
  thread: { brand: 'DMC', code },
  name: code,
  rgb: [0, 0, 0],
  symbol,
});
const chart = (): Chart => ({
  width: 3,
  height: 2,
  palette: [entry('310', '×'), entry('321', '+'), entry('666', '=')],
  cells: Uint16Array.from([0, 1, 2, 2, EMPTY, 0]),
});

describe('colour edits', () => {
  it('merges one colour into another and compacts the palette', () => {
    const m = mergeColours(chart(), 1, 2);
    expect(m.palette.map((p) => p.thread.code)).toEqual(['310', '666']);
    expect(Array.from(m.cells)).toEqual([0, 1, 1, 1, EMPTY, 0]);
    const m2 = mergeColours(chart(), 2, 0);
    expect(m2.palette.map((p) => p.thread.code)).toEqual(['310', '321']);
    expect(Array.from(m2.cells)).toEqual([0, 1, 0, 0, EMPTY, 0]);
  });

  it('replaces a thread and keeps its symbol', () => {
    const r = replaceThread(chart(), 1, {
      brand: 'DMC',
      code: '700',
      name: 'Green Bright',
      rgb: [7, 115, 27],
    });
    expect(r.palette[1]).toEqual({
      thread: { brand: 'DMC', code: '700' },
      name: 'Green Bright',
      rgb: [7, 115, 27],
      symbol: '+',
    });
    expect(r.cells).toEqual(chart().cells);
  });

  it('replacing with a thread already in the palette merges', () => {
    const r = replaceThread(chart(), 0, { brand: 'DMC', code: '666', name: '', rgb: [0, 0, 0] });
    expect(r.palette.map((p) => p.thread.code)).toEqual(['321', '666']);
    expect(Array.from(r.cells)).toEqual([1, 0, 1, 1, EMPTY, 1]);
  });

  it('re-applies edits by thread identity and skips stale ones', () => {
    const out = applyEdits(chart(), [
      { kind: 'merge', from: { brand: 'DMC', code: '321' }, into: { brand: 'DMC', code: '310' } },
      { kind: 'merge', from: { brand: 'DMC', code: '999' }, into: { brand: 'DMC', code: '310' } },
      {
        kind: 'replace',
        from: { brand: 'DMC', code: '666' },
        to: { brand: 'DMC', code: '700', name: 'x', rgb: [1, 2, 3] },
      },
    ]);
    expect(out.palette.map((p) => p.thread.code)).toEqual(['310', '700']);
    expect(Array.from(out.cells)).toEqual([0, 0, 1, 1, EMPTY, 0]);
  });
});

describe('edits on partial stitches, backstitch and knots', () => {
  it('remaps every layer when merging', () => {
    const chart = {
      width: 2,
      height: 1,
      cells: Uint16Array.from([0, 2]),
      palette: [0, 1, 2].map((i) => ({
        thread: { brand: 'DMC', code: String(310 + i) },
        name: String(i),
        rgb: [i, i, i] as [number, number, number],
        symbol: 'x',
      })),
      partials: [{ x: 0, y: 0, palette: 1, kind: 'half' as const, dir: '/' as const }],
      backstitches: [{ x1: 0, y1: 0, x2: 1, y2: 1, palette: 2 }],
      knots: [{ x: 1, y: 1, palette: 1 }],
    };
    const m = mergeColours(chart, 1, 2);
    expect(m.palette).toHaveLength(2);
    expect(Array.from(m.cells)).toEqual([0, 1]);
    expect(m.partials![0].palette).toBe(1);
    expect(m.backstitches![0].palette).toBe(1);
    expect(m.knots![0].palette).toBe(1);
  });
});

const E = EMPTY;
describe('unstitch, overrides, background', () => {
  const entry = (code: string): PaletteEntry => ({
    thread: { brand: 'DMC', code },
    name: code,
    rgb: [1, 2, 3],
    symbol: code,
  });
  const chart = () => ({
    width: 3,
    height: 3,
    // 0 = background on the border, 1 = centre
    cells: Uint16Array.from([0, 0, 0, 0, 1, 0, 0, 0, 2]),
    palette: [entry('a'), entry('b'), entry('c')],
    knots: [{ x: 1, y: 1, palette: 0 }],
  });

  it('finds the colour covering the border', () => {
    expect(dominantBorderColour(chart())).toBe(0);
  });

  it('unstitches a colour and removes its stitches from every layer', () => {
    const u = unstitchColour(chart(), 0);
    expect(Array.from(u.cells)).toEqual([E, E, E, E, 0, E, E, E, 1]);
    expect(u.palette.map((p) => p.thread.code)).toEqual(['b', 'c']);
    expect(u.knots).toEqual([]);
    const viaEdits = applyEdits(chart(), [{ kind: 'unstitch', from: { brand: 'DMC', code: 'a' } }]);
    expect(Array.from(viaEdits.cells)).toEqual(Array.from(u.cells));
  });

  it('applies overrides by thread key, adding and dropping palette entries', () => {
    const ov = emptyOverrides(3, 3);
    ov.cells.set(4, 'DMC:a'); // centre becomes background colour
    ov.cells.set(0, null); // corner unstitched
    ov.cells.set(8, 'DMC:z'); // new thread
    ov.entries.set('DMC:z', { thread: { brand: 'DMC', code: 'z' }, name: 'z', rgb: [9, 9, 9] });
    const out = applyOverrides(chart(), ov, () => '!');
    // 'b' and 'c' are no longer used and drop out; 'z' is added with a fresh symbol.
    expect(out.palette.map((p) => p.thread.code)).toEqual(['a', 'z']);
    expect(out.palette[1].symbol).toBe('!');
    expect(Array.from(out.cells)).toEqual([E, 0, 0, 0, 0, 0, 0, 0, 1]);
  });

  it('ignores overrides made at another size', () => {
    const ov = emptyOverrides(4, 3);
    ov.cells.set(0, null);
    const c = chart();
    expect(applyOverrides(c, ov, () => '!')).toBe(c);
  });

  it('keys blends distinctly', () => {
    const b = {
      ...entry('a'),
      blend: {
        thread: { brand: 'DMC', code: 'b' },
        name: 'b',
        rgb: [0, 0, 0] as [number, number, number],
      },
    };
    expect(paletteKey(b)).toBe('DMC:a+DMC:b');
    expect(paletteKey(entry('a'))).toBe('DMC:a');
  });
});
