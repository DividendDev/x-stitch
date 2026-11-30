import type { jsPDF as JsPDF } from 'jspdf';
import { paginate, type ChartPage } from '../core/chart/layout';
import { EMPTY, type Pattern } from '../core/pattern/model';
import { countByColour, finishedSizeCm, skeinsToBuy, stitchCount } from '../core/pattern/stats';

/** Chart geometry (mm, A4 portrait). */
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 10;
const CELL = 3;
const PER_X = 60;
const PER_Y = 84;
const OVERLAP = 2;
const GRID_X = 18;
const GRID_Y = 26;
const STRANDS = 2;

type RGB = [number, number, number];
const INK: RGB = [47, 42, 38];
const MUTED: RGB = [138, 128, 118];

const mix = (a: readonly number[], b: readonly number[], t: number): RGB =>
  [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)) as RGB;

export async function exportPatternPdf(pattern: Pattern): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  doc.setProperties({ title: pattern.title, creator: 'X-Stitch' });
  const layout = paginate(pattern.width, pattern.height, PER_X, PER_Y, OVERLAP);

  drawCover(doc, pattern, layout);
  const keyPages = drawKey(doc, pattern);
  const first = 1 + keyPages + 1;
  layout.pages.forEach((page) => {
    doc.addPage();
    drawChartPage(doc, pattern, page, layout.pages.length, first);
  });
  return doc.output('blob');
}

function drawCover(doc: JsPDF, p: Pattern, layout: ReturnType<typeof paginate>) {
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(p.title, MARGIN, 22);
  const size = finishedSizeCm(p.width, p.height, p.fabricCount);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(
    [
      `${p.width} × ${p.height} stitches  ·  ${p.fabricCount}-count  ·  ${size.width.toFixed(1)} × ${size.height.toFixed(1)} cm`,
      `${p.palette.length} colours  ·  ${stitchCount(p.cells).toLocaleString()} stitches`,
    ],
    MARGIN,
    30,
  );

  // Colour preview.
  const box = { x: MARGIN, y: 42, w: PAGE_W - 2 * MARGIN, h: 150 };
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
  const mapH = PAGE_H - MARGIN - mapTop;
  const mk = Math.min((PAGE_W - 2 * MARGIN) / p.width, mapH / p.height);
  const mx = MARGIN;
  doc.setDrawColor(...MUTED);
  doc.setLineWidth(0.2);
  doc.rect(mx, mapTop, p.width * mk, p.height * mk);
  const firstChart = 2 + keyPageCount(p);
  doc.setTextColor(...INK);
  for (const pg of layout.pages) {
    const x = mx + pg.x0 * mk;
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

const KEY_ROW = 7;
const KEY_TOP = 30;
const KEY_ROWS_PER_PAGE = Math.floor((PAGE_H - MARGIN - KEY_TOP) / KEY_ROW);

function keyPageCount(p: Pattern) {
  return Math.max(1, Math.ceil(p.palette.length / KEY_ROWS_PER_PAGE));
}

function drawKey(doc: JsPDF, p: Pattern): number {
  const counts = countByColour(p.cells, p.palette.length);
  const pages = keyPageCount(p);
  const cols = {
    sym: MARGIN,
    code: MARGIN + 14,
    name: MARGIN + 36,
    count: 160,
    skeins: PAGE_W - MARGIN,
  };
  for (let pg = 0; pg < pages; pg++) {
    doc.addPage();
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(pages > 1 ? `Key (${pg + 1}/${pages})` : 'Key', MARGIN, 18);
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text('DMC', cols.code, 26);
    doc.text('Name', cols.name, 26);
    doc.text('Stitches', cols.count, 26, { align: 'right' });
    doc.text(`Skeins (${STRANDS} strands)`, cols.skeins, 26, { align: 'right' });
    const rows = p.palette.slice(pg * KEY_ROWS_PER_PAGE, (pg + 1) * KEY_ROWS_PER_PAGE);
    rows.forEach((entry, r) => {
      const i = pg * KEY_ROWS_PER_PAGE + r;
      const y = KEY_TOP + r * KEY_ROW;
      const cy = y + KEY_ROW / 2;
      doc.setFillColor(...mix(entry.rgb, [255, 255, 255], 0.62));
      doc.setDrawColor(...MUTED);
      doc.setLineWidth(0.15);
      doc.rect(cols.sym, y + 0.75, 5.5, 5.5, 'FD');
      doc.setFillColor(...(entry.rgb as RGB));
      doc.rect(cols.sym + 6.5, y + 0.75, 5.5, 5.5, 'FD');
      doc.setTextColor(...INK);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(entry.symbol, cols.sym + 2.75, cy, { align: 'center', baseline: 'middle' });
      doc.text(entry.thread.code, cols.code, cy, { baseline: 'middle' });
      doc.setFont('helvetica', 'normal');
      doc.text(entry.name, cols.name, cy, { baseline: 'middle' });
      doc.text(counts[i].toLocaleString(), cols.count, cy, { align: 'right', baseline: 'middle' });
      doc.text(String(skeinsToBuy(counts[i], p.fabricCount, STRANDS)), cols.skeins, cy, {
        align: 'right',
        baseline: 'middle',
      });
      doc.setDrawColor(226, 218, 204);
      doc.line(MARGIN, y + KEY_ROW, PAGE_W - MARGIN, y + KEY_ROW);
    });
  }
  return pages;
}

function drawChartPage(
  doc: JsPDF,
  p: Pattern,
  page: ChartPage,
  total: number,
  firstNumber: number,
) {
  const { x0, y0, x1, y1 } = page;
  const shade = (x: number, y: number) =>
    (page.col > 0 && x < x0 + OVERLAP) || (page.row > 0 && y < y0 + OVERLAP);

  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(p.title, MARGIN, 13);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED);
  doc.text(
    `Page ${firstNumber + page.index}  ·  ${page.index + 1} / ${total}  ·  columns ${x0 + 1}–${x1}  ·  rows ${y0 + 1}–${y1}`,
    PAGE_W - MARGIN,
    13,
    { align: 'right' },
  );

  // Fills, merged into horizontal runs of identical colour.
  const pale = p.palette.map((e) => mix(e.rgb, [255, 255, 255], 0.62));
  const GREY: RGB = [200, 196, 190];
  for (let y = y0; y < y1; y++) {
    let runStart = x0;
    let runKey = '';
    let runColour: RGB | null = null;
    const flush = (end: number) => {
      if (runColour && end > runStart) {
        doc.setFillColor(...runColour);
        doc.rect(
          GRID_X + (runStart - x0) * CELL,
          GRID_Y + (y - y0) * CELL,
          (end - runStart) * CELL,
          CELL,
          'F',
        );
      }
    };
    for (let x = x0; x <= x1; x++) {
      let colour: RGB | null = null;
      if (x < x1) {
        const c = p.cells[y * p.width + x];
        const base = c === EMPTY ? null : pale[c];
        colour = shade(x, y) ? mix(base ?? [255, 255, 255], GREY, 0.45) : base;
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
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...INK);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const c = p.cells[y * p.width + x];
      if (c === EMPTY) continue;
      doc.text(
        p.palette[c].symbol,
        GRID_X + (x - x0 + 0.5) * CELL,
        GRID_Y + (y - y0 + 0.55) * CELL,
        {
          align: 'center',
          baseline: 'middle',
        },
      );
    }
  }

  // Grid lines.
  const right = GRID_X + (x1 - x0) * CELL;
  const bottom = GRID_Y + (y1 - y0) * CELL;
  doc.setDrawColor(165, 160, 152);
  doc.setLineWidth(0.08);
  for (let x = x0; x <= x1; x++) {
    if (x % 10) doc.line(GRID_X + (x - x0) * CELL, GRID_Y, GRID_X + (x - x0) * CELL, bottom);
  }
  for (let y = y0; y <= y1; y++) {
    if (y % 10) doc.line(GRID_X, GRID_Y + (y - y0) * CELL, right, GRID_Y + (y - y0) * CELL);
  }
  doc.setDrawColor(40, 34, 30);
  doc.setLineWidth(0.32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(...MUTED);
  for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
    const px = GRID_X + (x - x0) * CELL;
    doc.line(px, GRID_Y, px, bottom);
    if (x > 0) doc.text(String(x), px, GRID_Y - 1.5, { align: 'center' });
  }
  for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
    const py = GRID_Y + (y - y0) * CELL;
    doc.line(GRID_X, py, right, py);
    if (y > 0) doc.text(String(y), GRID_X - 1.5, py, { align: 'right', baseline: 'middle' });
  }
  doc.setLineWidth(0.4);
  doc.rect(GRID_X, GRID_Y, right - GRID_X, bottom - GRID_Y);

  // Centre arrows.
  doc.setFillColor(194, 101, 74);
  const cx = p.width / 2;
  const cy = p.height / 2;
  if (cx >= x0 && cx <= x1) {
    const px = GRID_X + (cx - x0) * CELL;
    doc.triangle(px - 1.6, GRID_Y - 5, px + 1.6, GRID_Y - 5, px, GRID_Y - 3, 'F');
    doc.triangle(px - 1.6, bottom + 5, px + 1.6, bottom + 5, px, bottom + 3, 'F');
  }
  if (cy >= y0 && cy <= y1) {
    const py = GRID_Y + (cy - y0) * CELL;
    doc.triangle(GRID_X - 7, py - 1.6, GRID_X - 7, py + 1.6, GRID_X - 5, py, 'F');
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
  for (let i = 0; i < p.cells.length; i++) {
    const c = p.cells[i];
    const rgb = c === EMPTY ? [255, 255, 255] : p.palette[c].rgb;
    data.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  }
  sctx.putImageData(data, 0, 0);
  const big = document.createElement('canvas');
  big.width = p.width * k;
  big.height = p.height * k;
  const bctx = big.getContext('2d')!;
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  return big.toDataURL('image/png');
}
