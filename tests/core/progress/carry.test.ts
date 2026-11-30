import { describe, expect, it } from 'vitest';
import { EMPTY, emptyProgress, type PaletteEntry } from '../../../src/core/pattern/model';
import { carryProgress } from '../../../src/core/progress/carry';

const entry = (code: string): PaletteEntry => ({
  thread: { brand: 'DMC', code },
  name: code,
  rgb: [0, 0, 0],
  symbol: code,
});

const shape = (cells: number[], palette: PaletteEntry[], width = cells.length) => ({
  id: 'p',
  width,
  height: cells.length / width,
  cells: Uint16Array.from(cells),
  palette,
});

describe('carrying progress onto an edited pattern', () => {
  it('keeps finished stitches whose thread is unchanged, even if its index moved', () => {
    const before = shape([0, 0, 1, 1], [entry('310'), entry('321')]);
    const prog = emptyProgress(before);
    prog.done.set([1, 1, 1, 0]);
    prog.doneCount = 3;
    prog.parked = [
      { x: 3, y: 0, paletteIndex: 1 },
      { x: 0, y: 0, paletteIndex: 0 },
    ];
    prog.sessions = [{ start: 1, end: 2, stitches: 3 }];
    // 321 moves to index 0; cell 1 becomes 666; 310 is gone from cell 1 only.
    const after = shape([1, 2, 0, EMPTY], [entry('321'), entry('310'), entry('666')]);
    const c = carryProgress(before, prog, after, 99);
    expect([...c.progress.done]).toEqual([1, 0, 1, 0]);
    expect(c.kept).toBe(2);
    expect(c.lost).toBe(1);
    expect(c.progress.doneCount).toBe(2);
    expect(c.progress.parked).toEqual([
      { x: 3, y: 0, paletteIndex: 0 },
      { x: 0, y: 0, paletteIndex: 1 },
    ]);
    expect(c.progress.sessions).toHaveLength(1);
    expect(c.progress.updatedAt).toBe(99);
  });

  it('starts afresh (keeping stitching time) when the size changed', () => {
    const before = shape([0, 0], [entry('310')]);
    const prog = emptyProgress(before);
    prog.done.set([1, 1]);
    prog.doneCount = 2;
    prog.sessions = [{ start: 1, end: 2, stitches: 2 }];
    const c = carryProgress(before, prog, shape([0, 0, 0], [entry('310')]));
    expect(c.kept).toBe(0);
    expect(c.lost).toBe(2);
    expect(c.progress.done).toHaveLength(3);
    expect(c.progress.sessions).toHaveLength(1);
  });
});
