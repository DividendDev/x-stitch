import { describe, expect, it } from 'vitest';
import { EMPTY } from '../../../src/core/pattern/model';
import {
  decodeHistory,
  encodeHistory,
  mergeStitchChanges,
  nearestUndone,
  ProgressState,
} from '../../../src/core/progress/tracker';
import { History } from '../../../src/core/progress/history';
import type { Change } from '../../../src/core/progress/tracker';

const cells = Uint16Array.from([0, 0, 1, EMPTY, 1, 1]);

describe('ProgressState', () => {
  it('counts totals per colour and ignores empty cells', () => {
    const s = new ProgressState(cells, 2);
    expect(Array.from(s.totalByColour)).toEqual([2, 3]);
    expect(s.totalCount).toBe(5);
    expect(s.setCells([3], 1)).toBeNull();
  });

  it('marks, reports only flipped cells and keeps counts in sync', () => {
    const s = new ProgressState(cells, 2);
    const ch = s.setCells([0, 2, 2, 4], 1)!;
    expect(Array.from(ch.indices)).toEqual([0, 2, 4]);
    expect(Array.from(s.doneByColour)).toEqual([1, 2]);
    expect(s.doneCount).toBe(3);
    expect(s.percent()).toBeCloseTo(60);
    expect(s.setCells([0], 1)).toBeNull();
  });

  it('undoes and redoes through History', () => {
    const s = new ProgressState(cells, 2);
    const h = new History<Change>();
    h.push(s.setCells([0, 1], 1)!);
    h.push(s.setCells([0], 0)!);
    h.push(s.setParked([{ x: 1, y: 1, paletteIndex: 1 }]));
    expect(s.doneCount).toBe(1);
    s.apply(h.undo()!, true);
    expect(s.parked).toEqual([]);
    s.apply(h.undo()!, true);
    expect(s.doneCount).toBe(2);
    s.apply(h.undo()!, true);
    expect(s.doneCount).toBe(0);
    expect(h.undo()).toBeUndefined();
    s.apply(h.redo()!, false);
    s.apply(h.redo()!, false);
    s.apply(h.redo()!, false);
    expect(Array.from(s.done)).toEqual([0, 1, 0, 0, 0, 0]);
    expect(s.parked).toHaveLength(1);
    expect(h.canRedo).toBe(false);
  });

  it('new actions clear the redo stack', () => {
    const h = new History<number>();
    h.push(1);
    h.undo();
    expect(h.canRedo).toBe(true);
    h.push(2);
    expect(h.canRedo).toBe(false);
  });

  it('merges a stroke of changes into one undoable change', () => {
    const s = new ProgressState(cells, 2);
    const a = s.setCells([0, 1], 1)!;
    const b = s.setCells([1], 0)!;
    const c = s.setCells([2], 1)!;
    const m = mergeStitchChanges([a, b, c])!;
    expect(Array.from(m.indices).sort()).toEqual([0, 2]);
    s.apply(m, true);
    expect(s.doneCount).toBe(0);
    const t = new ProgressState(cells, 2);
    const on = t.setCells([0], 1)!;
    const off = t.setCells([0], 0)!;
    expect(mergeStitchChanges([on, off])).toBeNull();
  });

  it('sanitises loaded done arrays', () => {
    const s = new ProgressState(cells, 2, Uint8Array.from([1, 0, 0, 1, 0, 7]));
    expect(Array.from(s.done)).toEqual([1, 0, 0, 0, 0, 1]);
    expect(s.doneCount).toBe(2);
  });
});

describe('ProgressState layers', () => {
  const cells = Uint16Array.from([0, 1, EMPTY, 0]);
  const layers = {
    partials: [{ palette: 1 }, { palette: 0 }],
    backstitches: [{ palette: 1 }, { palette: 1 }, { palette: 0 }],
    knots: [{ palette: 0 }],
    partialsDone: Uint8Array.from([1, 0]),
    backDone: Uint8Array.from([0, 1, 0]),
  };

  it('indexes every layer after the cells and counts each kind', () => {
    const s = new ProgressState(cells, 2, Uint8Array.from([1, 0, 0, 0]), [], layers);
    expect([s.partStart, s.backStart, s.knotStart, s.itemCount]).toEqual([4, 6, 9, 10]);
    expect(s.kindOf(5)).toBe('part');
    expect(s.kindOf(8)).toBe('back');
    expect(s.kindOf(9)).toBe('knot');
    expect([s.totalCount, s.doneCount]).toEqual([5, 2]);
    expect([s.backTotal, s.backDoneCount, s.knotTotal]).toEqual([3, 1, 1]);
    expect(Array.from(s.totalByColour)).toEqual([5, 4]);
    expect(Array.from(s.partialsDone)).toEqual([1, 0]);
  });

  it('marks and undoes items in any layer', () => {
    const s = new ProgressState(cells, 2, undefined, [], layers);
    const ch = s.setCells([0, 5, 8, 9], 1)!;
    expect(Array.from(ch.indices)).toEqual([0, 5, 8, 9]);
    expect(s.knotDoneCount).toBe(1);
    expect(s.backDone[2]).toBe(1);
    s.apply(ch, true);
    expect([s.doneCount, s.backDoneCount, s.knotDoneCount]).toEqual([1, 1, 0]);
    expect(s.percent()).toBeCloseTo((100 * 2) / 9);
  });
});

describe('nearestUndone', () => {
  // 4×3 grid; colour 0 at (0,0) and (3,2); colour 1 elsewhere, (1,1) done.
  const cells = Uint16Array.from([0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
  const done = new Uint8Array(12);
  done[5] = 1;

  it('finds the closest undone cell of a colour', () => {
    expect(nearestUndone({ cells, done }, 4, 0, 3.5, 2.5)).toBe(11);
    expect(nearestUndone({ cells, done }, 4, 0, 0.2, 0.2)).toBe(0);
  });

  it('skips done cells and handles any colour or none left', () => {
    expect(nearestUndone({ cells, done }, 4, 1, 1.5, 1.5)).not.toBe(5);
    expect(nearestUndone({ cells, done: new Uint8Array(12).fill(1) }, 4, null, 0, 0)).toBe(-1);
  });
});

describe('history persistence', () => {
  it('round-trips recent changes and stops at oversized ones', () => {
    const small: Change = {
      kind: 'stitch',
      indices: Uint32Array.from([3, 7]),
      before: Uint8Array.from([0, 1]),
      after: Uint8Array.from([1, 0]),
    };
    const park: Change = { kind: 'park', before: [], after: [{ x: 1, y: 2, paletteIndex: 0 }] };
    const big: Change = {
      kind: 'stitch',
      indices: new Uint32Array(30_000),
      before: new Uint8Array(30_000),
      after: new Uint8Array(30_000).fill(1),
    };
    const back = decodeHistory(encodeHistory([small, big, small, park]));
    expect(back).toHaveLength(2);
    expect(back[0]).toEqual(small);
    expect(back[1]).toEqual(park);
    expect(decodeHistory(encodeHistory([small, park], 1))).toEqual([park]);
    expect(decodeHistory('nonsense')).toEqual([]);
  });
});
