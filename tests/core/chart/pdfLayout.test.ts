import { describe, expect, it } from 'vitest';
import { paginate } from '../../../src/core/chart/layout';
import {
  DEFAULT_PDF_OPTIONS,
  normalizePdfOptions,
  pageGrid,
} from '../../../src/core/chart/pdfLayout';

describe('pdf page grid', () => {
  it('matches the original A4 3 mm layout', () => {
    expect(pageGrid(DEFAULT_PDF_OPTIONS)).toEqual({ perX: 60, perY: 84, overlap: 2 });
  });

  it('fits fewer, larger cells per page as the cell size grows', () => {
    const sizes = [2.5, 3, 3.5, 4.5].map((cellMm) => pageGrid({ paper: 'a4', cellMm }));
    expect(sizes.map((g) => g.perX)).toEqual([72, 60, 52, 40]);
    expect(sizes.map((g) => g.perY)).toEqual([100, 84, 72, 56]);
  });

  it('uses the US Letter page size', () => {
    const g = pageGrid({ paper: 'letter', cellMm: 3 });
    expect(g.perX).toBe(62);
    expect(g.perY).toBe(78);
  });

  it('paginates a pattern into more pages at larger print', () => {
    const count = (cellMm: number) => {
      const g = pageGrid({ paper: 'a4', cellMm });
      return paginate(200, 200, g.perX, g.perY, g.overlap).pages.length;
    };
    expect(count(2.5)).toBeLessThan(count(3));
    expect(count(4.5)).toBeGreaterThan(count(3));
  });

  it('normalises stored options', () => {
    expect(normalizePdfOptions(null)).toEqual(DEFAULT_PDF_OPTIONS);
    expect(
      normalizePdfOptions({ paper: 'letter', cellMm: 7, style: 'colour', equivalents: 'Anchor' }),
    ).toEqual({ paper: 'letter', cellMm: 3, style: 'colour', equivalents: 'Anchor' });
  });
});
