import type { jsPDF as JsPDF } from 'jspdf';
import { paginate, type ChartPage } from '../core/chart/layout';
import {
  CHART_FRAME,
  DEFAULT_PDF_OPTIONS,
  PAGE_OVERLAP,
  PAPER,
  pageGrid,
  type PdfOptions,
} from '../core/chart/pdfLayout';
import { EMPTY, type Corner, type PaletteEntry, type Pattern } from '../core/pattern/model';
import {
  CM_PER_INCH,
  countByColour,
  finishedSizeCm,
  SKEIN_LENGTH_CM,
  SKEIN_STRANDS,
  skeinsToBuy,
} from '../core/pattern/stats';

const MARGIN = 10;
const STRANDS = 2;

type RGB = [number, number, number];
const INK: RGB = [47, 42, 38];
const MUTED: RGB = [138, 128, 118];
const WHITE: RGB = [255, 255, 255];

const mix = (a: readonly number[], b: readonly number[], t: number): RGB =>
  [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)) as RGB;

/** Dash patterns (mm) that tell backstitch colours apart in print. */
const DASHES: number[][] = [[], [1.4, 0.7], [0.35, 0.55], [1.6, 0.5, 0.35, 0.5]];

const CORNERS: Record<Corner, [number, number]> = {
  tl: [0, 0],
  tr: [1, 0],
  bl: [0, 1],
  br: [1, 1],
};

export interface PdfExtras {
  /** Equivalent thread text for the key's extra column, e.g. "Anchor 403". */
  equivalent?(entry: PaletteEntry): string | undefined;
}

interface Ctx {
  doc: JsPDF;
  p: Pattern;
  o: PdfOptions;
  W: number;
  H: number;
  /** Order of each palette index among backstitch colours (for dashes), or -1. */
  backOrder: Int16Array;
}

/** Characters the standard PDF fonts (WinAnsi) can draw beyond Latin-1. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/**
 * Make text safe for jsPDF's standard fonts. One unsupported character makes
 * jsPDF re-encode the whole string, which prints as spaced-out garbage.
 */
export function pdfText(s: string): string {
  return s
    .replace(/≈/g, '~')
    .replace(/[→⇒]/g, '->')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, (ch) => (WIN_ANSI_EXTRA.has(ch) ? ch : '?'));
}

const one = (t: { brand: string; code: string }) =>
  t.brand === 'DMC' ? t.code : `${t.brand} ${t.code}`;
const codeOf = (e: PaletteEntry) =>
  e.blend ? `${one(e.thread)} + ${one(e.blend.thread)}` : one(e.thread);
const nameOf = (e: PaletteEntry) => (e.blend ? `${e.name} + ${e.blend.name}` : e.name);

export async function exportPatternPdf(
  pattern: Pattern,
  options: PdfOptions = DEFAULT_PDF_OPTIONS,
  extras: PdfExtras = {},
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const paper = PAPER[options.paper];
  const doc = new jsPDF({
    unit: 'mm',
    format: options.paper,
    orientation: 'portrait',
    compress: true,
  });
  doc.setProperties({ title: pattern.title, creator: 'X-Stitch' });
  // Every string passes through pdfText (see there for why).
  const rawText = doc.text.bind(doc);
  doc.text = ((
    text: string | string[],
    ...rest: Parameters<JsPDF['text']> extends [unknown, ...infer R] ? R : never
  ) => rawText(Array.isArray(text) ? text.map(pdfText) : pdfText(text), ...rest)) as JsPDF['text'];
  const grid = pageGrid(options);
  const layout = paginate(pattern.width, pattern.height, grid.perX, grid.perY, grid.overlap);
  const backOrder = new Int16Array(pattern.palette.length).fill(-1);
  let n = 0;
  for (const b of pattern.backstitches ?? [])
    if (backOrder[b.palette] < 0) backOrder[b.palette] = n++;
  const ctx: Ctx = { doc, p: pattern, o: options, W: paper.w, H: paper.h, backOrder };

  const rows = keyRows(ctx, extras);
  const keyPages = Math.max(1, Math.ceil(rows.length / keyRowsPerPage(ctx)));
  drawCover(ctx, layout, 2 + keyPages);
  drawKey(ctx, rows, keyPages, !!extras.equivalent && !!options.equivalents);
  const first = 1 + keyPages + 1;
  layout.pages.forEach((page) => {
    doc.addPage();
    drawChartPage(ctx, page, layout.pages.length, first);
  });
  return doc.output('blob');
}

function drawCover(c: Ctx, layout: ReturnType<typeof paginate>, firstChart: number) {
  const { doc, p, W, H } = c;
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(p.title, MARGIN, 22);
  const size = finishedSizeCm(p.width, p.height, p.fabricCount);
  const crosses = countByColour(p.cells, p.palette.length).reduce((a, b) => a + b, 0);
  const extra = [
    p.partials?.length ? `${p.partials.length.toLocaleString()} part stitches` : '',
    p.backstitches?.length ? `${p.backstitches.length.toLocaleString()} backstitches` : '',
    p.knots?.length ? `${p.knots.length.toLocaleString()} knots` : '',
  ].filter(Boolean);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(
    [
      `${p.width} × ${p.height} stitches  ·  ${p.fabricCount}-count${p.fabric ? ` ${p.fabric.name.toLowerCase()}` : ''}  ·  ${size.width.toFixed(1)} × ${size.height.toFixed(1)} cm`,
      `${p.palette.length} colours  ·  ${crosses.toLocaleString()} cross stitches${extra.length ? '  ·  ' + extra.join('  ·  ') : ''}`,
    ],
    MARGIN,
    30,
  );

  // Colour preview.
  const box = { x: MARGIN, y: 42, w: W - 2 * MARGIN, h: H * 0.5 };
  const img = previewPng(p);
  const k = Math.min(box.w / p.width, box.h / p.height);
  const iw = p.width * k;
  const ih = p.height * k;
  doc.addImage(
    img,
    'PNG',
    box.x + (box.w - iw) / 2,
    box.y + (box.h - ih) / 2,
    iw,
    ih,
    undefined,
    'FAST',
  );

  // Page map.
  const mapTop = box.y + box.h + 14;
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text('Chart pages', MARGIN, mapTop - 4);
  const mapH = H - MARGIN - mapTop;
  const mk = Math.min((W - 2 * MARGIN) / p.width, mapH / p.height);
  doc.setDrawColor(...MUTED);
  doc.setLineWidth(0.2);
  doc.rect(MARGIN, mapTop, p.width * mk, p.height * mk);
  doc.setTextColor(...INK);
  for (const pg of layout.pages) {
    const x = MARGIN + pg.x0 * mk;
    const y = mapTop + pg.y0 * mk;
    doc.rect(x, y, (pg.x1 - pg.x0) * mk, (pg.y1 - pg.y0) * mk);
    doc.text(
      String(firstChart + pg.index),
      x + ((pg.x1 - pg.x0) * mk) / 2,
      y + ((pg.y1 - pg.y0) * mk) / 2,
      {
        align: 'center',
        baseline: 'middle',
      },
    );
  }
}

// ---- Key ---------------------------------------------------------------------

type KeyRow =
  | { kind: 'heading'; text: string }
  | {
      kind: 'thread';
      entry: PaletteEntry;
      count: number;
      skeins: string;
      equiv?: string;
      layer: 'cross' | 'back' | 'knot';
      index: number;
    };

const KEY_ROW = 7;
const KEY_TOP = 30;
const keyRowsPerPage = (c: Ctx) => Math.floor((c.H - MARGIN - KEY_TOP) / KEY_ROW);

function keyRows(c: Ctx, extras: PdfExtras): KeyRow[] {
  const { p, o } = c;
  const counts = countByColour(p.cells, p.palette.length);
  for (const s of p.partials ?? []) if (s.palette < counts.length) counts[s.palette]++;
  const equiv = (e: PaletteEntry) =>
    o.equivalents && extras.equivalent ? extras.equivalent(e) : undefined;
  const skeins = (e: PaletteEntry, n: number) =>
    e.blend
      ? `${skeinsToBuy(n, p.fabricCount, 1)} + ${skeinsToBuy(n, p.fabricCount, 1)}`
      : String(skeinsToBuy(n, p.fabricCount, e.strands ?? STRANDS));
  const rows: KeyRow[] = [];
  p.palette.forEach((entry, i) => {
    if (counts[i])
      rows.push({
        kind: 'thread',
        entry,
        count: counts[i],
        skeins: skeins(entry, counts[i]),
        equiv: equiv(entry),
        layer: 'cross',
        index: i,
      });
  });

  if (p.backstitches?.length) {
    // Thread length per colour: the lines plus as much again for travel on the back.
    const lengthCm = new Float64Array(p.palette.length);
    const lines = new Uint32Array(p.palette.length);
    for (const b of p.backstitches) {
      lines[b.palette]++;
      lengthCm[b.palette] +=
        Math.hypot(b.x2 - b.x1, b.y2 - b.y1) * (CM_PER_INCH / p.fabricCount) * 2.4;
    }
    rows.push({ kind: 'heading', text: 'Backstitch (1 strand)' });
    p.palette.forEach((entry, i) => {
      if (!lines[i]) return;
      const sk = Math.max(1, Math.ceil(lengthCm[i] / (SKEIN_LENGTH_CM * SKEIN_STRANDS)));
      rows.push({
        kind: 'thread',
        entry,
        count: lines[i],
        skeins: String(sk),
        equiv: equiv(entry),
        layer: 'back',
        index: i,
      });
    });
  }
  if (p.knots?.length) {
    const knots = new Uint32Array(p.palette.length);
    for (const k of p.knots) knots[k.palette]++;
    rows.push({ kind: 'heading', text: 'French knots' });
    p.palette.forEach((entry, i) => {
      if (knots[i])
        rows.push({
          kind: 'thread',
          entry,
          count: knots[i],
          skeins: '1',
          equiv: equiv(entry),
          layer: 'knot',
          index: i,
        });
    });
  }
  return rows;
}

function fit(doc: JsPDF, text: string, width: number): string {
  text = pdfText(text);
  if (doc.getTextWidth(text) <= width) return text;
  let t = text;
  while (t.length > 1 && doc.getTextWidth(t + '…') > width) t = t.slice(0, -1);
  return t + '…';
}

function drawKey(c: Ctx, rows: KeyRow[], pages: number, showEquiv: boolean) {
  const { doc, W, o } = c;
  const per = keyRowsPerPage(c);
  const cols = {
    sym: MARGIN,
    code: MARGIN + 14,
    name: MARGIN + 46,
    equiv: W - 82,
    count: W - 36,
    skeins: W - MARGIN,
  };
  const nameWidth = (showEquiv ? cols.equiv : cols.count - 16) - cols.name - 3;
  for (let pg = 0; pg < pages; pg++) {
    doc.addPage();
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(pages > 1 ? `Key (${pg + 1}/${pages})` : 'Key', MARGIN, 18);
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.setFont('helvetica', 'normal');
    doc.text('Thread', cols.code, 26);
    doc.text('Name', cols.name, 26);
    if (showEquiv) doc.text(o.equivalents, cols.equiv, 26);
    doc.text('Count', cols.count, 26, { align: 'right' });
    doc.text(`Skeins`, cols.skeins, 26, { align: 'right' });
    rows.slice(pg * per, (pg + 1) * per).forEach((row, r) => {
      const y = KEY_TOP + r * KEY_ROW;
      const cy = y + KEY_ROW / 2;
      if (row.kind === 'heading') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...INK);
        doc.text(row.text, MARGIN, cy + 0.5, { baseline: 'middle' });
        return;
      }
      const { entry } = row;
      doc.setDrawColor(...MUTED);
      doc.setLineWidth(0.15);
      if (row.layer === 'cross') {
        doc.setFillColor(
          ...(c.o.style === 'colour'
            ? (entry.rgb as RGB)
            : c.o.style === 'symbols'
              ? WHITE
              : mix(entry.rgb, WHITE, 0.62)),
        );
        doc.rect(cols.sym, y + 0.75, 5.5, 5.5, 'FD');
        doc.setFillColor(...(entry.rgb as RGB));
        doc.rect(cols.sym + 6.5, y + 0.75, 5.5, 5.5, 'FD');
        if (c.o.style !== 'colour') {
          doc.setTextColor(...INK);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9);
          doc.text(entry.symbol, cols.sym + 2.75, cy, { align: 'center', baseline: 'middle' });
        }
      } else if (row.layer === 'back') {
        doc.setDrawColor(...(entry.rgb as RGB));
        doc.setLineWidth(0.6);
        doc.setLineDashPattern(DASHES[c.backOrder[row.index] % DASHES.length], 0);
        doc.line(cols.sym, cy, cols.sym + 12, cy);
        doc.setLineDashPattern([], 0);
      } else {
        doc.setFillColor(...(entry.rgb as RGB));
        doc.circle(cols.sym + 3, cy, 1.4, 'FD');
      }
      doc.setTextColor(...INK);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(fit(doc, codeOf(entry), cols.name - cols.code - 2), cols.code, cy, {
        baseline: 'middle',
      });
      doc.setFont('helvetica', 'normal');
      doc.text(fit(doc, nameOf(entry), nameWidth), cols.name, cy, { baseline: 'middle' });
      if (showEquiv && row.equiv)
        doc.text(fit(doc, row.equiv, cols.count - 18 - cols.equiv), cols.equiv, cy, {
          baseline: 'middle',
        });
      doc.text(row.count.toLocaleString(), cols.count, cy, { align: 'right', baseline: 'middle' });
      doc.text(row.skeins, cols.skeins, cy, { align: 'right', baseline: 'middle' });
      doc.setDrawColor(226, 218, 204);
      doc.setLineWidth(0.15);
      doc.line(MARGIN, y + KEY_ROW, W - MARGIN, y + KEY_ROW);
    });
  }
}

// ---- Chart pages ---------------------------------------------------------------

function drawChartPage(c: Ctx, page: ChartPage, total: number, firstNumber: number) {
  const { doc, p, o, W } = c;
  const CELL = o.cellMm;
  const GX = CHART_FRAME.left;
  const GY = CHART_FRAME.top;
  const { x0, y0, x1, y1 } = page;
  const shade = (x: number, y: number) =>
    (page.col > 0 && x < x0 + PAGE_OVERLAP) || (page.row > 0 && y < y0 + PAGE_OVERLAP);
  const X = (x: number) => GX + (x - x0) * CELL;
  const Y = (y: number) => GY + (y - y0) * CELL;

  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(p.title, MARGIN, 13);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text(
    `Page ${firstNumber + page.index}  ·  ${page.index + 1} / ${total}  ·  columns ${x0 + 1}–${x1}  ·  rows ${y0 + 1}–${y1}`,
    W - MARGIN,
    13,
    { align: 'right' },
  );

  // Fills, merged into horizontal runs of identical colour.
  const fill = p.palette.map((e) =>
    o.style === 'colour' ? (e.rgb as RGB) : o.style === 'symbols' ? null : mix(e.rgb, WHITE, 0.62),
  );
  const GREY: RGB = [200, 196, 190];
  for (let y = y0; y < y1; y++) {
    let runStart = x0;
    let runKey = '';
    let runColour: RGB | null = null;
    const flush = (end: number) => {
      if (runColour && end > runStart) {
        doc.setFillColor(...runColour);
        doc.rect(X(runStart), Y(y), (end - runStart) * CELL, CELL, 'F');
      }
    };
    for (let x = x0; x <= x1; x++) {
      let colour: RGB | null = null;
      if (x < x1) {
        const ci = p.cells[y * p.width + x];
        const base = ci === EMPTY ? null : fill[ci];
        colour = shade(x, y) ? mix(base ?? WHITE, GREY, 0.45) : base;
      }
      const key = colour ? colour.join(',') : '';
      if (key !== runKey || x === x1) {
        flush(x);
        runStart = x;
        runKey = key;
        runColour = colour;
      }
    }
  }

  // Symbols.
  const symbols = o.style !== 'colour';
  const fontPt = 6.6 * (CELL / 3);
  if (symbols) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontPt);
    doc.setTextColor(...INK);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const ci = p.cells[y * p.width + x];
        if (ci === EMPTY) continue;
        doc.text(p.palette[ci].symbol, X(x + 0.5), Y(y + 0.55), {
          align: 'center',
          baseline: 'middle',
        });
      }
    }
  }

  // Part stitches: the shape in the thread colour, with a small symbol.
  for (const s of p.partials ?? []) {
    if (s.x < x0 || s.x >= x1 || s.y < y0 || s.y >= y1) continue;
    const e = p.palette[s.palette];
    if (!e) continue;
    const colour = o.style === 'colour' ? (e.rgb as RGB) : mix(e.rgb, WHITE, 0.3);
    const [cu, cv] = CORNERS[s.corner ?? 'tl'];
    const px = X(s.x);
    const py = Y(s.y);
    doc.setFillColor(...colour);
    doc.setDrawColor(...colour);
    let sx = 0.5;
    let sy = 0.5;
    if (s.kind === 'half') {
      doc.setLineWidth(CELL * 0.2);
      doc.setLineCap('round');
      const slash = s.dir === '/';
      doc.line(
        px + 0.15 * CELL,
        py + (slash ? 0.85 : 0.15) * CELL,
        px + 0.85 * CELL,
        py + (slash ? 0.15 : 0.85) * CELL,
      );
      doc.setLineCap('butt');
    } else if (s.kind === 'quarter') {
      doc.setLineWidth(CELL * 0.2);
      doc.setLineCap('round');
      doc.line(
        px + (cu ? 0.85 : 0.15) * CELL,
        py + (cv ? 0.85 : 0.15) * CELL,
        px + 0.5 * CELL,
        py + 0.5 * CELL,
      );
      doc.setLineCap('butt');
      sx = cu ? 0.72 : 0.28;
      sy = cv ? 0.72 : 0.28;
    } else if (s.kind === 'threeQuarter') {
      doc.triangle(
        px + cu * CELL,
        py + cv * CELL,
        px + (1 - cu) * CELL,
        py + cv * CELL,
        px + cu * CELL,
        py + (1 - cv) * CELL,
        'F',
      );
      sx = cu ? 0.7 : 0.3;
      sy = cv ? 0.7 : 0.3;
    } else {
      doc.rect(
        px + (cu ? 0.5 : 0.06) * CELL,
        py + (cv ? 0.5 : 0.06) * CELL,
        0.44 * CELL,
        0.44 * CELL,
        'F',
      );
      sx = cu ? 0.75 : 0.25;
      sy = cv ? 0.75 : 0.25;
    }
    if (symbols) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fontPt * 0.6);
      doc.setTextColor(...INK);
      doc.text(e.symbol, px + sx * CELL, py + (sy + 0.04) * CELL, {
        align: 'center',
        baseline: 'middle',
      });
    }
  }

  // Grid lines.
  const right = X(x1);
  const bottom = Y(y1);
  doc.setDrawColor(165, 160, 152);
  doc.setLineWidth(0.08);
  for (let x = x0; x <= x1; x++) if (x % 10) doc.line(X(x), GY, X(x), bottom);
  for (let y = y0; y <= y1; y++) if (y % 10) doc.line(GX, Y(y), right, Y(y));
  doc.setDrawColor(40, 34, 30);
  doc.setLineWidth(0.32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(...MUTED);
  for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
    doc.line(X(x), GY, X(x), bottom);
    if (x > 0) doc.text(String(x), X(x), GY - 1.5, { align: 'center' });
  }
  for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
    doc.line(GX, Y(y), right, Y(y));
    if (y > 0) doc.text(String(y), GX - 1.5, Y(y), { align: 'right', baseline: 'middle' });
  }
  doc.setLineWidth(0.4);
  doc.rect(GX, GY, right - GX, bottom - GY);

  // Backstitch over the grid, then knots.
  const inPage = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  doc.setLineCap('round');
  for (const b of p.backstitches ?? []) {
    if (!inPage(b.x1, b.y1) && !inPage(b.x2, b.y2)) continue;
    const e = p.palette[b.palette];
    if (!e) continue;
    doc.setDrawColor(...(e.rgb as RGB));
    doc.setLineWidth(Math.max(0.35, CELL * 0.15));
    doc.setLineDashPattern(DASHES[c.backOrder[b.palette] % DASHES.length], 0);
    const cx0 = Math.min(Math.max(b.x1, x0), x1);
    const cy0 = Math.min(Math.max(b.y1, y0), y1);
    const cx1 = Math.min(Math.max(b.x2, x0), x1);
    const cy1 = Math.min(Math.max(b.y2, y0), y1);
    doc.line(X(cx0), Y(cy0), X(cx1), Y(cy1));
  }
  doc.setLineDashPattern([], 0);
  doc.setLineCap('butt');
  for (const k of p.knots ?? []) {
    if (!inPage(k.x, k.y)) continue;
    const e = p.palette[k.palette];
    if (!e) continue;
    doc.setFillColor(...(e.rgb as RGB));
    doc.setDrawColor(...INK);
    doc.setLineWidth(0.15);
    doc.circle(X(k.x), Y(k.y), CELL * 0.28, 'FD');
  }

  // Centre arrows.
  doc.setFillColor(194, 101, 74);
  const cx = p.width / 2;
  const cy = p.height / 2;
  if (cx >= x0 && cx <= x1) {
    const px = X(cx);
    doc.triangle(px - 1.6, GY - 5, px + 1.6, GY - 5, px, GY - 3, 'F');
    doc.triangle(px - 1.6, bottom + 5, px + 1.6, bottom + 5, px, bottom + 3, 'F');
  }
  if (cy >= y0 && cy <= y1) {
    const py = Y(cy);
    doc.triangle(GX - 7, py - 1.6, GX - 7, py + 1.6, GX - 5, py, 'F');
    doc.triangle(right + 3.5, py - 1.6, right + 3.5, py + 1.6, right + 1.5, py, 'F');
  }
}

function previewPng(p: Pattern): string {
  const k = Math.max(1, Math.floor(1600 / Math.max(p.width, p.height)));
  const small = document.createElement('canvas');
  small.width = p.width;
  small.height = p.height;
  const sctx = small.getContext('2d')!;
  const data = sctx.createImageData(p.width, p.height);
  const fabric = p.fabric?.rgb ?? [255, 255, 255];
  for (let i = 0; i < p.cells.length; i++) {
    const ci = p.cells[i];
    const rgb = ci === EMPTY ? fabric : p.palette[ci].rgb;
    data.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  }
  for (const s of p.partials ?? []) {
    const e = p.palette[s.palette];
    const i = s.y * p.width + s.x;
    if (e && p.cells[i] === EMPTY) data.data.set([...e.rgb, 255], i * 4);
  }
  sctx.putImageData(data, 0, 0);
  const big = document.createElement('canvas');
  big.width = p.width * k;
  big.height = p.height * k;
  const bctx = big.getContext('2d')!;
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  bctx.lineCap = 'round';
  bctx.lineWidth = Math.max(1, k * 0.25);
  for (const b of p.backstitches ?? []) {
    const e = p.palette[b.palette];
    if (!e) continue;
    bctx.strokeStyle = `rgb(${e.rgb.join(',')})`;
    bctx.beginPath();
    bctx.moveTo(b.x1 * k, b.y1 * k);
    bctx.lineTo(b.x2 * k, b.y2 * k);
    bctx.stroke();
  }
  return big.toDataURL('image/png');
}
