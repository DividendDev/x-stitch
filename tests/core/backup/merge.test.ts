import { describe, expect, it } from 'vitest';
import {
  diffContent,
  isEmptyDiff,
  mergeContent,
  type Content,
} from '../../../src/core/backup/merge';
import type { Pattern, Progress } from '../../../src/core/pattern/model';

const pat = (id: string, updatedAt: number, w = 2): Pattern => ({
  id,
  title: id,
  width: w,
  height: 1,
  fabricCount: 14,
  palette: [],
  cells: new Uint16Array(w),
  source: { kind: 'image' },
  createdAt: 0,
  updatedAt,
});
const prog = (id: string, updatedAt: number, n = 2): Progress => ({
  patternId: id,
  done: new Uint8Array(n),
  doneCount: 0,
  parked: [],
  updatedAt,
});
const c = (x: Partial<Content>): Content => ({
  patterns: [],
  progress: [],
  threadCharts: [],
  stash: [],
  photos: [],
  deleted: [],
  ...x,
});

describe('mergeContent', () => {
  it('keeps the newer copy of each record and the union of both sides', () => {
    const a = c({ patterns: [pat('p', 5), pat('onlyA', 1)], progress: [prog('p', 9)] });
    const b = c({ patterns: [pat('p', 7), pat('onlyB', 1)], progress: [prog('p', 3)] });
    const m = mergeContent(a, b);
    expect(m.patterns.map((p) => [p.id, p.updatedAt]).sort()).toEqual([
      ['onlyA', 1],
      ['onlyB', 1],
      ['p', 7],
    ]);
    expect(m.progress[0].updatedAt).toBe(9);
  });

  it('drops progress that no longer fits the winning pattern', () => {
    const a = c({ patterns: [pat('p', 1, 2)], progress: [prog('p', 9, 2)] });
    const b = c({ patterns: [pat('p', 5, 3)] });
    const m = mergeContent(a, b);
    expect(m.patterns[0].width).toBe(3);
    expect(m.progress).toHaveLength(0);
  });

  it('applies deletions made after the last edit, and lets later edits survive', () => {
    const a = c({ patterns: [pat('gone', 5), pat('edited', 20)] });
    const b = c({
      deleted: [
        { key: 'pattern:gone', deletedAt: 10 },
        { key: 'pattern:edited', deletedAt: 10 },
      ],
    });
    const m = mergeContent(a, b);
    expect(m.patterns.map((p) => p.id)).toEqual(['edited']);
    expect(m.deleted).toEqual([{ key: 'pattern:gone', deletedAt: 10 }]);
  });

  it('merges stash per thread and photos by id', () => {
    const a = c({
      patterns: [pat('p', 1)],
      stash: [{ key: 'DMC:310', skeins: 1, updatedAt: 1 }],
      photos: [{ id: 'x', patternId: 'p' }],
    });
    const b = c({
      stash: [
        { key: 'DMC:310', skeins: 3, updatedAt: 2 },
        { key: 'DMC:321', skeins: 1, updatedAt: 1 },
      ],
      photos: [
        { id: 'x', patternId: 'p' },
        { id: 'y', patternId: 'p' },
        { id: 'orphan', patternId: 'nope' },
      ],
    });
    const m = mergeContent(a, b);
    expect(m.stash.find((s) => s.key === 'DMC:310')!.skeins).toBe(3);
    expect(m.stash).toHaveLength(2);
    expect(m.photos.map((p) => p.id)).toEqual(['x', 'y']);
  });
});

describe('diffContent', () => {
  it('lists what the base needs to match the merge', () => {
    const base = c({
      patterns: [pat('p', 1), pat('gone', 1)],
      photos: [{ id: 'a', patternId: 'p' }],
    });
    const merged = c({
      patterns: [pat('p', 2)],
      photos: [
        { id: 'a', patternId: 'p' },
        { id: 'b', patternId: 'p' },
      ],
      deleted: [{ key: 'pattern:gone', deletedAt: 3 }],
    });
    const d = diffContent(base, merged);
    expect(d.patterns.map((p) => p.id)).toEqual(['p']);
    expect(d.removePatterns).toEqual(['gone']);
    expect(d.photoIds).toEqual(['b']);
    expect(d.deleted).toHaveLength(1);
    expect(isEmptyDiff(diffContent(merged, merged))).toBe(true);
  });
});
