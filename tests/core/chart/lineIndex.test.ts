import { describe, expect, it } from 'vitest';
import { LineIndex, partialsByCell, segmentDistance2 } from '../../../src/core/chart/lineIndex';

describe('LineIndex', () => {
  const backs = [
    { x1: 0, y1: 0, x2: 4, y2: 0, palette: 0 },
    { x1: 40, y1: 40, x2: 70, y2: 41, palette: 1 },
  ];
  const knots = [{ x: 10, y: 10, palette: 0 }];
  const idx = new LineIndex(backs, knots, 100, 16);

  it('measures distance to a segment, clamped to its ends', () => {
    expect(segmentDistance2(2, 1, 0, 0, 4, 0)).toBeCloseTo(1);
    expect(segmentDistance2(6, 0, 0, 0, 4, 0)).toBeCloseTo(4);
  });

  it('queries by rectangle across buckets', () => {
    expect(idx.query(60, 30, 65, 50).back).toEqual([1]);
    expect(idx.query(0, 0, 12, 12)).toEqual({ back: [0], knot: [0] });
    expect(idx.query(80, 80, 90, 90)).toEqual({ back: [], knot: [] });
  });

  it('hit-tests lines and knots near a point, nearest first', () => {
    expect(idx.hit(2, 0.2, 0.4).map((h) => h.index)).toEqual([0]);
    expect(idx.hit(2, 1, 0.4)).toEqual([]);
    expect(idx.hit(10.1, 10.2, 0.4)).toMatchObject([{ kind: 'knot', index: 0 }]);
    expect(idx.hit(55, 40.5, 0.3)).toMatchObject([{ kind: 'back', index: 1 }]);
  });

  it('groups part stitches by cell', () => {
    const m = partialsByCell(
      [
        { x: 1, y: 0, palette: 0, kind: 'quarter', corner: 'tl' },
        { x: 1, y: 0, palette: 1, kind: 'threeQuarter', corner: 'br', dir: '/' },
        { x: 0, y: 1, palette: 0, kind: 'half', dir: '\\' },
      ],
      3,
    );
    expect(m.get(1)).toEqual([0, 1]);
    expect(m.get(3)).toEqual([2]);
  });
});
