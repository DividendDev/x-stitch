import { describe, expect, it } from 'vitest';
import {
  base64ToU16,
  decodeBackup,
  encodeBackup,
  u16ToBase64,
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

describe('backup codec', () => {
  it('round-trips patterns and progress', () => {
    const json = encodeBackup([pattern], [progress], 99);
    const back = decodeBackup(json);
    expect(back.exportedAt).toBe(99);
    expect(back.patterns[0]).toEqual(pattern);
    expect(back.patterns[0].cells).toBeInstanceOf(Uint16Array);
    expect(back.progress[0]).toEqual(progress);
    expect(back.progress[0].done).toBeInstanceOf(Uint8Array);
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
    const bad = JSON.parse(encodeBackup([pattern], []));
    bad.patterns[0].width = 4;
    expect(() => decodeBackup(JSON.stringify(bad))).toThrow('Corrupt');
  });

  it('drops progress that does not match its pattern', () => {
    const json = encodeBackup([pattern], [progress, { ...progress, patternId: 'ghost' }]);
    expect(decodeBackup(json).progress).toHaveLength(1);
  });
});
