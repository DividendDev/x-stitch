import { describe, expect, it } from 'vitest';
import {
  base64ToU16,
  bytesToBase64,
  decodeBackup,
  encodeBackup,
  u16ToBase64,
  type BackupContent,
} from '../../../src/core/backup/codec';
import { EMPTY, type Pattern, type Progress } from '../../../src/core/pattern/model';

const pattern: Pattern = {
  id: 'p1',
  title: 'Test',
  width: 3,
  height: 2,
  fabricCount: 14,
  palette: [{ thread: { brand: 'DMC', code: '310' }, name: 'Black', rgb: [0, 0, 0], symbol: '×' }],
  cells: Uint16Array.from([0, 0, EMPTY, 0, 0, 0]),
  source: { kind: 'image', name: 'cat.jpg' },
  createdAt: 1,
  updatedAt: 2,
};
const progress: Progress = {
  patternId: 'p1',
  done: Uint8Array.from([1, 0, 0, 1, 1, 0]),
  doneCount: 3,
  parked: [{ x: 1, y: 1, paletteIndex: 0 }],
  updatedAt: 3,
};
const content = (c: Partial<BackupContent>): BackupContent => ({
  patterns: [],
  progress: [],
  threadCharts: [],
  stash: [],
  photos: [],
  deleted: [],
  ...c,
});

describe('backup codec', () => {
  it('round-trips patterns and progress', () => {
    const json = encodeBackup(content({ patterns: [pattern], progress: [progress] }), 99);
    const back = decodeBackup(json);
    expect(back.exportedAt).toBe(99);
    expect(back.patterns[0]).toEqual(pattern);
    expect(back.patterns[0].cells).toBeInstanceOf(Uint16Array);
    expect(back.progress[0]).toEqual(progress);
    expect(back.progress[0].done).toBeInstanceOf(Uint8Array);
  });

  it('round-trips v2 stitch types, progress layers and library data', () => {
    const p2: Pattern = {
      ...pattern,
      partials: [{ x: 2, y: 0, palette: 0, kind: 'threeQuarter', corner: 'bl' }],
      backstitches: [{ x1: 0, y1: 0, x2: 2.5, y2: 1, palette: 0 }],
      knots: [{ x: 1.5, y: 1.5, palette: 0 }],
      fabric: { name: 'Black', rgb: [34, 32, 31] },
      palette: [
        {
          ...pattern.palette[0],
          blend: {
            thread: { brand: 'DMC', code: '317' },
            name: 'Pewter Gray',
            rgb: [108, 108, 108],
          },
        },
      ],
    };
    const g2: Progress = {
      ...progress,
      partialsDone: Uint8Array.from([1]),
      backDone: Uint8Array.from([0]),
      knotsDone: Uint8Array.from([1]),
      sessions: [{ start: 1, end: 2, stitches: 3 }],
    };
    const lib = content({
      patterns: [p2],
      progress: [g2],
      threadCharts: [
        {
          id: 'Anchor',
          name: 'Anchor',
          threads: [{ code: '403', name: 'Black', rgb: [0, 0, 0] }],
          source: 'pack',
          updatedAt: 5,
        },
      ],
      stash: [{ key: 'DMC:310', skeins: 2, updatedAt: 4 }],
      photos: [
        { id: 'ph', patternId: 'p1', takenAt: 9, percent: 50, type: 'image/jpeg', data: 'AAAA' },
      ],
      deleted: [{ key: 'pattern:old', deletedAt: 7 }],
    });
    const back = decodeBackup(encodeBackup(lib, 1));
    expect(back.patterns[0]).toEqual(p2);
    expect(back.progress[0]).toEqual(g2);
    expect(back.threadCharts).toEqual(lib.threadCharts);
    expect(back.stash).toEqual(lib.stash);
    expect(back.photos).toEqual(lib.photos);
    expect(back.deleted).toEqual(lib.deleted);
  });

  it('reads version 1 files', () => {
    const v1 = JSON.stringify({
      app: 'x-stitch',
      version: 1,
      exportedAt: 5,
      patterns: [{ ...pattern, cells: u16ToBase64(pattern.cells) }],
      progress: [{ ...progress, done: bytesToBase64(progress.done) }],
    });
    const back = decodeBackup(v1);
    expect(back.patterns[0]).toEqual(pattern);
    expect(back.progress[0].done).toEqual(progress.done);
    expect(back.progress[0].partialsDone).toBeUndefined();
    expect(back.threadCharts).toEqual([]);
    expect(back.stash).toEqual([]);
  });

  it('encodes Uint16 little-endian', () => {
    const a = Uint16Array.from([0, 1, 0xffff, 0x1234]);
    expect(base64ToU16(u16ToBase64(a))).toEqual(a);
    expect(u16ToBase64(Uint16Array.from([0x0102]))).toBe(btoa('\x02\x01'));
  });

  it('handles large arrays', () => {
    const big = new Uint16Array(400 * 400).map((_, i) => i % 60);
    expect(base64ToU16(u16ToBase64(big))).toEqual(big);
  });

  it('rejects foreign or corrupt files', () => {
    expect(() => decodeBackup('nope')).toThrow('Not a backup file');
    expect(() => decodeBackup('{"app":"other","version":1}')).toThrow('Not a backup file');
    expect(() =>
      decodeBackup('{"app":"x-stitch","version":99,"patterns":[],"progress":[]}'),
    ).toThrow('newer');
    const bad = JSON.parse(encodeBackup(content({ patterns: [pattern] })));
    bad.patterns[0].width = 4;
    expect(() => decodeBackup(JSON.stringify(bad))).toThrow('Corrupt');
  });

  it('drops progress that does not match its pattern', () => {
    const json = encodeBackup(
      content({ patterns: [pattern], progress: [progress, { ...progress, patternId: 'ghost' }] }),
    );
    expect(decodeBackup(json).progress).toHaveLength(1);
  });
});
