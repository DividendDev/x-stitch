import { describe, expect, it } from 'vitest';
import { EMPTY } from '../../../src/core/pattern/model';
import { mergeStitchChanges, ProgressState } from '../../../src/core/progress/tracker';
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
