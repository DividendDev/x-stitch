import type { PageGrid } from './layout';

export type Paper = 'a4' | 'letter';
export type ChartStyle = 'symbols' | 'symbolsColour' | 'colour';

export interface PdfOptions {
  paper: Paper;
  /** Chart cell size in millimetres. */
  cellMm: number;
  style: ChartStyle;
  /** Brand to list equivalents for in the key ('' for none). */
  equivalents: string;
}

export const DEFAULT_PDF_OPTIONS: PdfOptions = {
  paper: 'a4',
  cellMm: 3,
  style: 'symbolsColour',
  equivalents: '',
};

export const CELL_SIZES = [2.5, 3, 3.5, 4.5] as const;

/** Portrait page sizes in mm. */
export const PAPER: Record<Paper, { w: number; h: number; label: string }> = {
  a4: { w: 210, h: 297, label: 'A4' },
  letter: { w: 215.9, h: 279.4, label: 'US Letter' },
};

/** Chart page frame (mm): the grid's top-left corner and the space kept clear around it. */
export const CHART_FRAME = { left: 18, top: 26, right: 10, bottom: 19 } as const;

/** Rows/columns repeated between neighbouring chart pages. */
export const PAGE_OVERLAP = 2;

/** How many cells fit on a chart page for these options. */
export function pageGrid(o: Pick<PdfOptions, 'paper' | 'cellMm'>): PageGrid {
  const { w, h } = PAPER[o.paper];
  const f = CHART_FRAME;
  return {
    perX: Math.floor((w - f.left - f.right) / o.cellMm + 1e-9),
    perY: Math.floor((h - f.top - f.bottom) / o.cellMm + 1e-9),
    overlap: PAGE_OVERLAP,
  };
}

/** Accept stored options from older versions or other devices. */
export function normalizePdfOptions(o: Partial<PdfOptions> | null | undefined): PdfOptions {
  const d = DEFAULT_PDF_OPTIONS;
  return {
    paper: o?.paper === 'letter' ? 'letter' : 'a4',
    cellMm: CELL_SIZES.includes(o?.cellMm as (typeof CELL_SIZES)[number]) ? o!.cellMm! : d.cellMm,
    style: o?.style === 'symbols' || o?.style === 'colour' ? o.style : d.style,
    equivalents: typeof o?.equivalents === 'string' ? o.equivalents : '',
  };
}

/** Settings key for a pattern's PDF options. */
export const pdfOptionsKey = (patternId: string) => `pdf:${patternId}`;
