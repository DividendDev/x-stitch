import { describe, expect, it } from 'vitest';
import type { Content } from '../../../src/core/backup/merge';
import {
  backupFileName,
  backupsToPrune,
  contentStamp,
  fnv1a,
} from '../../../src/core/backup/rotation';
import type { Pattern, Progress } from '../../../src/core/pattern/model';

const empty = (): Content => ({
  patterns: [],
  progress: [],
  threadCharts: [],
  stash: [],
  photos: [],
  deleted: [],
});

describe('backup rotation', () => {
  it('names one file per local day', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 59).getTime())).toBe(
      'x-stitch-backup-2026-01-05.json',
    );
  });

  it('keeps the newest backups and ignores other files', () => {
    const names = [
      'x-stitch-backup-2026-11-01.json',
      'notes.txt',
      'x-stitch-backup-2026-11-03.json',
      'x-stitch-backup-2026-10-30.json',
      'x-stitch-backup-2026-11-02.json',
      'x-stitch-backup-2026-11-02 (1).json',
    ];
    expect(backupsToPrune(names, 2)).toEqual([
      'x-stitch-backup-2026-11-01.json',
      'x-stitch-backup-2026-10-30.json',
    ]);
    expect(backupsToPrune(names, 7)).toEqual([]);
  });

  it('hashes like FNV-1a', () => {
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
  });

  it('changes the stamp when any record changes, in any order', () => {
    const p = { id: 'a', updatedAt: 1 } as Pattern;
    const g = { patternId: 'a', updatedAt: 5 } as Progress;
    const base = { ...empty(), patterns: [p], progress: [g] };
    const stamp = contentStamp(base);
    expect(contentStamp({ ...empty(), progress: [g], patterns: [p] })).toBe(stamp);
    expect(contentStamp({ ...base, progress: [{ ...g, updatedAt: 6 }] })).not.toBe(stamp);
    expect(contentStamp({ ...base, deleted: [{ key: 'photo:x', deletedAt: 1 }] })).not.toBe(stamp);
    expect(contentStamp(empty())).toBe(`0-${fnv1a('')}`);
  });
});
