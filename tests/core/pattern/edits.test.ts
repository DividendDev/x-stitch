import { describe, expect, it } from 'vitest';
import {
  applyEdits,
  mergeColours,
  replaceThread,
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
