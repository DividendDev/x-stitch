import { relativeLuminance } from '../../core/color/convert';
import { LineIndex, partialsByCell } from '../../core/chart/lineIndex';
import type { ChartPage } from '../../core/chart/layout';
import {
  EMPTY,
  type Backstitch,
  type Corner,
  type Knot,
  type PaletteEntry,
  type ParkMarker,
  type PartStitch,
} from '../../core/pattern/model';
import type { Viewport } from '../../core/view/viewport';

export interface RenderModel {
  width: number;
  height: number;
  cells: Uint16Array;
  palette: PaletteEntry[];
  /** Present in the tracker; absent in the converter preview. */
  done?: Uint8Array;
  parked?: ParkMarker[];
  /** Bare fabric colour, shown in unstitched cells. */
  fabric?: readonly [number, number, number];
  partials?: PartStitch[];
  backstitches?: Backstitch[];
  knots?: Knot[];
  /** Done flags parallel to the layers above (tracker only). */
  partialsDone?: Uint8Array;
  backDone?: Uint8Array;
  knotsDone?: Uint8Array;
}

export type DisplayMode = 'auto' | 'colour' | 'symbol';

export type Theme = 'light' | 'dark';

export interface RenderOptions {
  mode: DisplayMode;
  focus: number | null;
  theme?: Theme;
  /** Symbol size multiplier (1 = default). */
  symbolScale?: number;
  boldSymbols?: boolean;
  /** Row/column rulers along the top and left edges. */
  rulers?: boolean;
  /** Highlight the hovered (or last touched) row and column. */
  crosshair?: boolean;
  /** Printed page boundaries to outline. */
  pages?: ChartPage[] | null;
  /** Cells to pick out (1); every other stitch fades, as for an out-of-focus colour. */
  highlight?: Uint8Array | null;
}

/** Options that change how tiles are drawn (the rest only affect overlays). */
const TILE_OPTIONS = ['mode', 'focus', 'theme', 'symbolScale', 'boldSymbols', 'highlight'] as const;

interface Palette {
  bg: string;
  shadow: string;
  outline: string;
  ruler: string;
  rulerInk: string;
  rulerMark: string;
}

const THEMES: Record<Theme, Palette> = {
  light: {
    bg: '#e9e3d8',
    shadow: 'rgba(60,45,30,0.08)',
    outline: 'rgba(60,45,30,0.45)',
    ruler: 'rgba(250,247,241,0.94)',
    rulerInk: 'rgba(60,48,38,0.85)',
    rulerMark: 'rgba(194,101,74,0.9)',
  },
  dark: {
    bg: '#1d1b19',
    shadow: 'rgba(0,0,0,0.3)',
    outline: 'rgba(0,0,0,0.6)',
    ruler: 'rgba(38,35,32,0.94)',
    rulerInk: 'rgba(230,222,210,0.85)',
    rulerMark: 'rgba(232,140,110,0.95)',
  },
};

const CORNERS: Record<Corner, [number, number]> = {
  tl: [0, 0],
  tr: [1, 0],
  bl: [0, 1],
  br: [1, 1],
};

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Tile {
  bucket: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  canvas: AnyCanvas;
  pixels: number;
}

const FABRIC: RGB = [255, 253, 249];

const BUCKETS = [6, 8, 11, 16, 22, 32, 45, 64, 90, 128];
/** Below this many device pixels per cell, draw the 1px-per-cell overview only. */
const OVERVIEW_BELOW = 6;
/** In 'auto' mode, symbols appear from this bucket upwards. */
const SYMBOL_BUCKET = 16;
const TILE_TARGET_PX = 512;
const CACHE_BUDGET_PX = 24_000_000;
const FRAME_BUDGET_MS = 6;

type RGB = [number, number, number];

function mix(a: readonly number[], b: readonly number[], t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] * (1 - t) + b[i] * t)) as RGB;
}
function packABGR([r, g, b]: RGB): number {
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
function unpackABGR(v: number): RGB {
  return [v & 255, (v >> 8) & 255, (v >> 16) & 255];
}
function css([r, g, b]: RGB, a = 1) {
  return a === 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

interface Swatch {
  solid: RGB;
  pale: RGB;
  ink: string;
  doneInk: string;
}

/**
 * Canvas renderer for a stitch grid.
 * - Zoomed out: a 1px-per-cell overview bitmap scaled with nearest-neighbour.
 * - Zoomed in: tiles rendered at a bucketed resolution and cached (LRU);
 *   changed cells invalidate only the tiles that contain them.
 * Missing tiles fall back to the scaled overview so frames never block.
 */
export class PatternRenderer {
  private ctx: CanvasRenderingContext2D;
  private model: RenderModel | null = null;
  private fabricPx = packABGR(FABRIC);
  private opts: RenderOptions = { mode: 'auto', focus: null };
  private theme: Palette = THEMES.light;
  private dimTarget: RGB = [236, 231, 223];
  /** Grid ink chosen to show on the fabric colour. */
  private gridInk = { fine: 'rgba(40,30,20,0.14)', major: 'rgba(40,30,20,0.42)' };
  private partsAt = new Map<number, number[]>();
  private hasPart = new Uint8Array(0);
  private lines = new LineIndex();
  private flash: { x: number; y: number; until: number } | null = null;
  private view: Viewport = { scale: 1, x: 0, y: 0 };
  private cssW = 1;
  private cssH = 1;
  private dpr = 1;

  private swatches: Swatch[] = [];
  private fillColours = new Uint32Array(0); // per palette index × 4 variants
  private overview: AnyCanvas | null = null;
  private overviewData: ImageData | null = null;
  private overviewPixels = new Uint32Array(0);
  private overviewDirty = false;

  private tiles = new Map<string, Tile>();
  private cachePixels = 0;
  private raf = 0;
  private hover: { x: number; y: number } | null = null;
  onFrame?: () => void;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    this.ctx = ctx;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.tiles.clear();
  }

  setModel(model: RenderModel) {
    this.model = model;
    this.partsAt = partialsByCell(model.partials, model.width);
    this.hasPart = new Uint8Array(model.cells.length);
    for (const k of this.partsAt.keys()) this.hasPart[k] = 1;
    this.lines = new LineIndex(model.backstitches, model.knots, model.width);
    this.rebuildSwatches();
    this.overview = makeCanvas(model.width, model.height);
    this.overviewData = new ImageData(model.width, model.height);
    this.overviewPixels = new Uint32Array(this.overviewData.data.buffer);
    this.repaintAll();
  }

  /** Call after palette edits that keep cell indices (e.g. thread replaced). */
  paletteChanged() {
    this.rebuildSwatches();
    this.repaintAll();
  }

  setOptions(opts: RenderOptions) {
    const prev = this.opts;
    this.opts = opts;
    this.theme = THEMES[opts.theme ?? 'light'];
    if (TILE_OPTIONS.some((k) => prev[k] !== opts[k])) {
      this.repaintAll();
    } else this.requestDraw();
  }

  /** Briefly ring a cell (e.g. after jumping to it). */
  flashCell(x: number, y: number) {
    this.flash = { x, y, until: performance.now() + 1400 };
    this.requestDraw();
  }

  setViewport(v: Viewport) {
    this.view = v;
    this.requestDraw();
  }

  setHover(cell: { x: number; y: number } | null) {
    if (cell?.x === this.hover?.x && cell?.y === this.hover?.y) return;
    this.hover = cell;
    this.requestDraw();
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    this.requestDraw();
  }

  /**
   * Stitches changed (done state): update overview pixels and drop affected
   * tiles. Accepts cell indices or tracker item indices (cells, then part
   * stitches, backstitches and knots).
   */
  invalidateCells(items: ArrayLike<number>) {
    const m = this.model;
    if (!m || items.length === 0) return;
    const N = m.cells.length;
    const P = m.partials?.length ?? 0;
    let indices: ArrayLike<number> = items;
    let beyond = false;
    for (let k = 0; k < items.length && !beyond; k++) beyond = items[k] >= N;
    if (beyond) {
      const cells: number[] = [];
      for (let k = 0; k < items.length; k++) {
        const i = items[k];
        if (i < N) cells.push(i);
        else if (i < N + P) {
          const p = m.partials![i - N];
          cells.push(p.y * m.width + p.x);
        }
      }
      indices = cells;
      if (!cells.length) return this.requestDraw();
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -1,
      maxY = -1;
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      this.overviewPixels[i] = this.fillFor(i);
      const x = i % m.width;
      const y = (i - x) / m.width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    this.overviewDirty = true;
    const small = indices.length < 64;
    for (const [key, t] of this.tiles) {
      if (t.x1 <= minX || t.x0 > maxX || t.y1 <= minY || t.y0 > maxY) continue;
      let hit = !small;
      if (small) {
        for (let k = 0; k < indices.length && !hit; k++) {
          const i = indices[k];
          const x = i % m.width;
          const y = (i - x) / m.width;
          hit = x >= t.x0 && x < t.x1 && y >= t.y0 && y < t.y1;
        }
      }
      if (hit) this.dropTile(key, t);
    }
    this.requestDraw();
  }

  /** Parking markers are an overlay; just redraw. */
  overlayChanged() {
    this.requestDraw();
  }

  requestDraw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw();
    });
  }

  // ---------------------------------------------------------------------------

  private rebuildSwatches() {
    const m = this.model!;
    this.swatches = m.palette.map((p) => {
      const solid = [...p.rgb] as RGB;
      const pale = mix(solid, [255, 255, 255], 0.62);
      return {
        solid,
        pale,
        ink: relativeLuminance(...pale) > 0.35 ? 'rgba(35,30,26,0.9)' : 'rgba(255,255,255,0.95)',
        doneInk: css(
          relativeLuminance(...solid) > 0.4
            ? mix(solid, [0, 0, 0], 0.35)
            : mix(solid, [255, 255, 255], 0.4),
        ),
      };
    });
    const fabric = [...(m.fabric ?? FABRIC)] as RGB;
    this.fabricPx = packABGR(fabric);
    this.gridInk =
      relativeLuminance(...fabric) > 0.25
        ? { fine: 'rgba(40,30,20,0.14)', major: 'rgba(40,30,20,0.42)' }
        : { fine: 'rgba(255,255,255,0.12)', major: 'rgba(255,255,255,0.38)' };
    // Out-of-focus colours fade towards the fabric, so they recede in any theme.
    const DIM_TARGET = mix(fabric, [128, 128, 128], 0.12);
    this.dimTarget = DIM_TARGET;
    // Variants: 0 solid, 1 pale, 2 solid dimmed, 3 pale dimmed.
    this.fillColours = new Uint32Array(this.swatches.length * 4);
    this.swatches.forEach((s, i) => {
      this.fillColours[i * 4] = packABGR(s.solid);
      this.fillColours[i * 4 + 1] = packABGR(s.pale);
      this.fillColours[i * 4 + 2] = packABGR(mix(s.solid, DIM_TARGET, 0.82));
      this.fillColours[i * 4 + 3] = packABGR(mix(s.pale, DIM_TARGET, 0.82));
    });
  }

  /** Whether the stitch in cell i, of palette colour c, is faded back. */
  private dimmed(i: number, c: number): boolean {
    const hl = this.opts.highlight;
    if (hl && hl.length === this.model!.cells.length && !hl[i]) return true;
    return this.opts.focus !== null && this.opts.focus !== c;
  }

  private fillFor(i: number): number {
    const m = this.model!;
    const c = m.cells[i];
    if (c === EMPTY || c >= this.swatches.length) {
      // A cell of only part stitches shows its first one's colour when zoomed out.
      const parts = this.hasPart[i] ? this.partsAt.get(i) : undefined;
      if (!parts) return this.fabricPx;
      const p = m.partials![parts[0]];
      if (p.palette >= this.swatches.length) return this.fabricPx;
      const pale = m.partialsDone ? !m.partialsDone[parts[0]] : this.opts.mode === 'symbol';
      const dim = this.dimmed(i, p.palette);
      return this.fillColours[p.palette * 4 + (pale ? 1 : 0) + (dim ? 2 : 0)];
    }
    const pale = m.done ? !m.done[i] : this.opts.mode === 'symbol';
    const dim = this.dimmed(i, c);
    return this.fillColours[c * 4 + (pale ? 1 : 0) + (dim ? 2 : 0)];
  }

  private repaintAll() {
    const m = this.model;
    if (!m) return;
    for (let i = 0; i < m.cells.length; i++) this.overviewPixels[i] = this.fillFor(i);
    this.overviewDirty = true;
    this.tiles.clear();
    this.cachePixels = 0;
    this.requestDraw();
  }

  private flushOverview() {
    if (!this.overviewDirty || !this.overview || !this.overviewData) return;
    (this.overview.getContext('2d') as Ctx2D).putImageData(this.overviewData, 0, 0);
    this.overviewDirty = false;
  }

  private draw() {
    const m = this.model;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.theme.bg;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!m || !this.overview) return;
    this.flushOverview();

    const s = this.view.scale * this.dpr; // device px per cell
    const ox = this.view.x * this.dpr;
    const oy = this.view.y * this.dpr;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const vx0 = Math.max(0, Math.floor(-ox / s));
    const vy0 = Math.max(0, Math.floor(-oy / s));
    const vx1 = Math.min(m.width, Math.ceil((W - ox) / s));
    const vy1 = Math.min(m.height, Math.ceil((H - oy) / s));

    // Soft shadow under the fabric.
    ctx.fillStyle = this.theme.shadow;
    ctx.fillRect(ox + 2 * this.dpr, oy + 3 * this.dpr, m.width * s, m.height * s);

    let needsMore = false;
    if (s < OVERVIEW_BELOW) {
      ctx.imageSmoothingEnabled = s < 1;
      ctx.drawImage(this.overview, ox, oy, m.width * s, m.height * s);
      if (s >= 3) this.drawMajorGrid(ctx, s, ox, oy, vx0, vy0, vx1, vy1);
    } else {
      const bucket = BUCKETS.find((b) => b >= s) ?? BUCKETS[BUCKETS.length - 1];
      const tc = Math.max(4, Math.ceil(TILE_TARGET_PX / bucket));
      const deadline = performance.now() + FRAME_BUDGET_MS;
      for (let ty = Math.floor(vy0 / tc) * tc; ty < vy1; ty += tc) {
        for (let tx = Math.floor(vx0 / tc) * tc; tx < vx1; tx += tc) {
          const x1 = Math.min(m.width, tx + tc);
          const y1 = Math.min(m.height, ty + tc);
          const dx0 = Math.round(ox + tx * s);
          const dy0 = Math.round(oy + ty * s);
          const dw = Math.round(ox + x1 * s) - dx0;
          const dh = Math.round(oy + y1 * s) - dy0;
          let tile = this.getTile(bucket, tx, ty);
          if (!tile && performance.now() < deadline) tile = this.renderTile(bucket, tx, ty, x1, y1);
          if (tile) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(tile.canvas, dx0, dy0, dw, dh);
          } else {
            needsMore = true;
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(this.overview, tx, ty, x1 - tx, y1 - ty, dx0, dy0, dw, dh);
          }
        }
      }
    }

    // Outline.
    ctx.strokeStyle = this.theme.outline;
    ctx.lineWidth = Math.max(1, this.dpr);
    ctx.strokeRect(ox, oy, m.width * s, m.height * s);

    this.drawLines(ctx, s, ox, oy, vx0, vy0, vx1, vy1);
    this.drawOverlays(ctx, s, ox, oy);
    if (this.opts.rulers) this.drawRulers(ctx, s, ox, oy);
    this.onFrame?.();
    if (needsMore || this.flash) this.requestDraw();
  }

  private drawMajorGrid(
    ctx: CanvasRenderingContext2D,
    s: number,
    ox: number,
    oy: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ) {
    ctx.strokeStyle = this.gridInk.major;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
      const px = Math.round(ox + x * s) + 0.5;
      ctx.moveTo(px, oy + y0 * s);
      ctx.lineTo(px, oy + y1 * s);
    }
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
      const py = Math.round(oy + y * s) + 0.5;
      ctx.moveTo(ox + x0 * s, py);
      ctx.lineTo(ox + x1 * s, py);
    }
    ctx.stroke();
  }

  private drawOverlays(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number) {
    const m = this.model!;
    if (m.parked?.length) {
      const r = Math.max(7 * this.dpr, s * 0.36);
      for (const p of m.parked) {
        const cx = ox + (p.x + 0.5) * s;
        const cy = oy + (p.y + 0.5) * s;
        const sw = this.swatches[p.paletteIndex];
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = sw ? css(sw.solid) : '#000';
        ctx.fill();
        ctx.lineWidth = Math.max(1.5 * this.dpr, r * 0.28);
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        ctx.lineWidth = Math.max(1, this.dpr);
        ctx.strokeStyle = 'rgba(30,25,20,0.8)';
        ctx.beginPath();
        ctx.arc(cx, cy, r + ctx.lineWidth, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const h = this.hover;
    const inGrid = !!h && h.x >= 0 && h.y >= 0 && h.x < m.width && h.y < m.height;
    if (this.opts.crosshair && inGrid) {
      ctx.fillStyle = 'rgba(194,101,74,0.13)';
      ctx.fillRect(ox, oy + h!.y * s, m.width * s, s);
      ctx.fillRect(ox + h!.x * s, oy, s, m.height * s);
    }
    if (this.opts.pages && this.opts.pages.length > 1) this.drawPages(ctx, s, ox, oy);
    if (this.flash) {
      const left = this.flash.until - performance.now();
      if (left <= 0) this.flash = null;
      else {
        const t = 1 - left / 1400;
        const r = s * (0.8 + 2.2 * (1 - Math.abs(Math.sin(t * Math.PI * 3)))) + 6 * this.dpr;
        ctx.strokeStyle = `rgba(194,101,74,${Math.min(1, left / 400)})`;
        ctx.lineWidth = Math.max(2, 2.5 * this.dpr);
        ctx.beginPath();
        ctx.arc(ox + (this.flash.x + 0.5) * s, oy + (this.flash.y + 0.5) * s, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (h && inGrid && s >= 4) {
      ctx.strokeStyle = 'rgba(194,101,74,0.95)';
      ctx.lineWidth = Math.max(2, this.dpr * 1.5);
      ctx.strokeRect(ox + h.x * s, oy + h.y * s, s, s);
    }
  }

  /** Colour for a part stitch, backstitch or knot given its done state. */
  private strokeColour(palette: number, done: boolean | null): string {
    const sw = this.swatches[palette];
    if (!sw) return '#000';
    const dim = this.opts.focus !== null && this.opts.focus !== palette;
    // Undone shapes are paler than done ones, but less so than full cells:
    // a thin shape needs more colour to stay visible on the fabric.
    const base =
      done === false || (done === null && this.opts.mode === 'symbol')
        ? mix(sw.solid, [255, 255, 255], 0.38)
        : sw.solid;
    return css(dim ? mix(base, this.dimTarget, 0.82) : base);
  }

  private drawPart(ctx: Ctx2D, p: PartStitch, k: number, px: number, py: number, b: number) {
    const m = this.model!;
    const done = m.partialsDone ? !!m.partialsDone[k] : null;
    const colour = this.strokeColour(p.palette, done);
    const at = (u: number, v: number): [number, number] => [px + u * b, py + v * b];
    const [cu, cv] = CORNERS[p.corner ?? 'tl'];
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, b * 0.26);
    ctx.beginPath();
    if (p.kind === 'half') {
      const slash = p.dir === '/';
      ctx.moveTo(...at(0.12, slash ? 0.88 : 0.12));
      ctx.lineTo(...at(0.88, slash ? 0.12 : 0.88));
      ctx.stroke();
    } else if (p.kind === 'quarter') {
      ctx.moveTo(...at(cu ? 0.88 : 0.12, cv ? 0.88 : 0.12));
      ctx.lineTo(...at(0.5, 0.5));
      ctx.stroke();
    } else if (p.kind === 'threeQuarter') {
      ctx.moveTo(...at(cu, cv));
      ctx.lineTo(...at(1 - cu, cv));
      ctx.lineTo(...at(cu, 1 - cv));
      ctx.closePath();
      ctx.fill();
    } else {
      const inset = 0.08;
      ctx.rect(
        px + (cu ? 0.5 : inset) * b,
        py + (cv ? 0.5 : inset) * b,
        (0.5 - inset) * b,
        (0.5 - inset) * b,
      );
      ctx.fill();
    }
    if (done && b >= 11) {
      // Done tick: a small light cross at the stitch's centre of mass.
      const sw = this.swatches[p.palette];
      if (!sw) return;
      const cx = p.kind === 'half' ? 0.5 : cu ? 0.72 : 0.28;
      const cy = p.kind === 'half' ? 0.5 : cv ? 0.72 : 0.28;
      const r = b * 0.1;
      ctx.strokeStyle = sw.doneInk;
      ctx.lineWidth = Math.max(1, b * 0.07);
      ctx.beginPath();
      ctx.moveTo(px + cx * b - r, py + cy * b - r);
      ctx.lineTo(px + cx * b + r, py + cy * b + r);
      ctx.moveTo(px + cx * b + r, py + cy * b - r);
      ctx.lineTo(px + cx * b - r, py + cy * b + r);
      ctx.stroke();
    }
  }

  /** Backstitch and knots, drawn every frame over the tiles. */
  private drawLines(
    ctx: CanvasRenderingContext2D,
    s: number,
    ox: number,
    oy: number,
    vx0: number,
    vy0: number,
    vx1: number,
    vy1: number,
  ) {
    const m = this.model!;
    if (this.lines.empty) return;
    const { back, knot } = this.lines.query(vx0 - 1, vy0 - 1, vx1 + 1, vy1 + 1);
    ctx.lineCap = 'round';
    const w = Math.max(1.4 * this.dpr, s * 0.13);
    for (const i of back) {
      const l = m.backstitches![i];
      // Full colour either way (pale lines vanish on light fabric); undone is dashed.
      const done = m.backDone ? !!m.backDone[i] : null;
      ctx.strokeStyle = this.strokeColour(l.palette, true);
      ctx.lineWidth = done === false ? w * 0.85 : w;
      ctx.setLineDash(done === false ? [w * 1.5, w * 1.3] : []);
      ctx.beginPath();
      ctx.moveTo(ox + l.x1 * s, oy + l.y1 * s);
      ctx.lineTo(ox + l.x2 * s, oy + l.y2 * s);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const r = Math.max(2 * this.dpr, s * 0.2);
    for (const i of knot) {
      const n = m.knots![i];
      const done = m.knotsDone ? !!m.knotsDone[i] : null;
      // Undone: a ring in the thread colour; done: a filled dot.
      const colour = this.strokeColour(n.palette, true);
      ctx.beginPath();
      ctx.arc(ox + n.x * s, oy + n.y * s, r, 0, Math.PI * 2);
      if (done === false) {
        ctx.lineWidth = Math.max(1.5 * this.dpr, r * 0.45);
        ctx.strokeStyle = colour;
        ctx.stroke();
      } else {
        ctx.fillStyle = colour;
        ctx.fill();
        ctx.lineWidth = Math.max(1, this.dpr);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.stroke();
      }
    }
  }

  private drawPages(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number) {
    const pages = this.opts.pages!;
    ctx.save();
    ctx.strokeStyle = 'rgba(40,90,160,0.75)';
    ctx.lineWidth = Math.max(1.5, 2 * this.dpr);
    ctx.setLineDash([6 * this.dpr, 4 * this.dpr]);
    for (const p of pages) {
      ctx.strokeRect(ox + p.x0 * s, oy + p.y0 * s, (p.x1 - p.x0) * s, (p.y1 - p.y0) * s);
    }
    ctx.setLineDash([]);
    const fs = Math.round(12 * this.dpr);
    ctx.font = `700 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of pages) {
      const x = ox + p.x0 * s + fs * 1.4;
      const y = oy + p.y0 * s + fs * 1.4;
      ctx.fillStyle = 'rgba(40,90,160,0.9)';
      ctx.beginPath();
      ctx.arc(x, y, fs, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(p.index + 1), x, y + 0.5);
    }
    ctx.restore();
  }

  private drawRulers(ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number) {
    const m = this.model!;
    const t = this.theme;
    const R = Math.round(20 * this.dpr);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const h = this.hover;
    ctx.save();
    ctx.fillStyle = t.ruler;
    ctx.fillRect(0, 0, W, R);
    ctx.fillRect(0, R, R, H - R);
    // Highlight the hovered row/column.
    if (h && h.x >= 0 && h.x < m.width) {
      ctx.fillStyle = 'rgba(194,101,74,0.22)';
      ctx.fillRect(ox + h.x * s, 0, s, R);
    }
    if (h && h.y >= 0 && h.y < m.height) {
      ctx.fillStyle = 'rgba(194,101,74,0.22)';
      ctx.fillRect(0, oy + h.y * s, R, s);
    }
    // Ticks every cell when there's room, every 5 and 10 otherwise; labels every 10.
    const step = s >= 5 ? 1 : s >= 1.2 ? 5 : 10;
    const labelEvery = s * 10 >= 22 * this.dpr ? 10 : s * 50 >= 22 * this.dpr ? 50 : 100;
    ctx.strokeStyle = t.rulerInk;
    ctx.fillStyle = t.rulerInk;
    ctx.lineWidth = 1;
    const fs = Math.round(9.5 * this.dpr);
    ctx.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const tick = (n: number) => (n % 10 === 0 ? R * 0.5 : n % 5 === 0 ? R * 0.32 : R * 0.18);
    const xa = Math.max(0, Math.floor((R - ox) / s / step) * step);
    const xb = Math.min(m.width, Math.ceil((W - ox) / s));
    ctx.beginPath();
    for (let n = xa; n <= xb; n += step) {
      const px = Math.round(ox + n * s) + 0.5;
      if (px < R) continue;
      ctx.moveTo(px, R);
      ctx.lineTo(px, R - tick(n));
    }
    const ya = Math.max(0, Math.floor((R - oy) / s / step) * step);
    const yb = Math.min(m.height, Math.ceil((H - oy) / s));
    for (let n = ya; n <= yb; n += step) {
      const py = Math.round(oy + n * s) + 0.5;
      if (py < R) continue;
      ctx.moveTo(R, py);
      ctx.lineTo(R - tick(n), py);
    }
    ctx.stroke();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let n = Math.ceil(xa / labelEvery) * labelEvery; n <= xb; n += labelEvery) {
      const px = ox + n * s;
      if (px > R + 2 && n > 0) ctx.fillText(String(n), px + 2 * this.dpr, 2 * this.dpr);
    }
    ctx.save();
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'right';
    for (let n = Math.ceil(ya / labelEvery) * labelEvery; n <= yb; n += labelEvery) {
      const py = oy + n * s;
      if (py > R + 2 && n > 0) ctx.fillText(String(n), -py - 2 * this.dpr, 2 * this.dpr);
    }
    ctx.restore();
    // Centre arrows.
    ctx.fillStyle = t.rulerMark;
    const a = R * 0.32;
    const cx = ox + (m.width / 2) * s;
    if (cx > R && cx < W) {
      ctx.beginPath();
      ctx.moveTo(cx - a, R - a * 1.2);
      ctx.lineTo(cx + a, R - a * 1.2);
      ctx.lineTo(cx, R);
      ctx.fill();
    }
    const cy = oy + (m.height / 2) * s;
    if (cy > R && cy < H) {
      ctx.beginPath();
      ctx.moveTo(R - a * 1.2, cy - a);
      ctx.lineTo(R - a * 1.2, cy + a);
      ctx.lineTo(R, cy);
      ctx.fill();
    }
    ctx.fillStyle = t.ruler;
    ctx.fillRect(0, 0, R, R);
    ctx.restore();
  }

  private key(bucket: number, tx: number, ty: number) {
    return `${bucket}:${tx}:${ty}`;
  }

  private getTile(bucket: number, tx: number, ty: number): Tile | undefined {
    const k = this.key(bucket, tx, ty);
    const t = this.tiles.get(k);
    if (t) {
      this.tiles.delete(k); // LRU bump
      this.tiles.set(k, t);
    }
    return t;
  }

  private dropTile(key: string, t: Tile) {
    this.tiles.delete(key);
    this.cachePixels -= t.pixels;
  }

  private renderTile(bucket: number, x0: number, y0: number, x1: number, y1: number): Tile {
    const m = this.model!;
    const b = bucket;
    const cw = x1 - x0;
    const ch = y1 - y0;
    const canvas = makeCanvas(cw * b, ch * b);
    const ctx = canvas.getContext('2d') as Ctx2D;

    // Fills: scale the overview region up with nearest-neighbour.
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.overview!, x0, y0, cw, ch, 0, 0, cw * b, ch * b);

    const symbols =
      this.opts.mode === 'symbol' || (this.opts.mode === 'auto' && b >= SYMBOL_BUCKET);
    const done = m.done;

    // Part stitches: bare fabric with the stitch shapes on top.
    if (m.partials?.length) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * m.width + x;
          if (!this.hasPart[i]) continue;
          const px = (x - x0) * b;
          const py = (y - y0) * b;
          if (m.cells[i] === EMPTY) {
            ctx.fillStyle = css(unpackABGR(this.fabricPx));
            ctx.fillRect(px, py, b, b);
          }
          for (const k of this.partsAt.get(i)!) this.drawPart(ctx, m.partials[k], k, px, py, b);
        }
      }
    }

    // Done marks: a cross in each finished stitch.
    if (done && b >= 11) {
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1, b * 0.11);
      const inset = b * 0.2;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * m.width + x;
          const c = m.cells[i];
          if (!done[i] || c === EMPTY) continue;
          const sw = this.swatches[c];
          if (!sw) continue;
          ctx.strokeStyle = this.dimmed(i, c) ? 'rgba(0,0,0,0.08)' : sw.doneInk;
          const px = (x - x0) * b;
          const py = (y - y0) * b;
          ctx.beginPath();
          ctx.moveTo(px + inset, py + inset);
          ctx.lineTo(px + b - inset, py + b - inset);
          ctx.moveTo(px + b - inset, py + inset);
          ctx.lineTo(px + inset, py + b - inset);
          ctx.stroke();
        }
      }
    }

    if (symbols) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${this.opts.boldSymbols ? 800 : 600} ${Math.round(b * 0.64 * (this.opts.symbolScale ?? 1))}px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * m.width + x;
          const c = m.cells[i];
          if (c === EMPTY || (done && done[i])) continue;
          const p = m.palette[c];
          if (!p) continue;
          const dim = this.dimmed(i, c);
          ctx.fillStyle = dim ? 'rgba(60,50,40,0.12)' : this.swatches[c].ink;
          ctx.fillText(p.symbol, (x - x0 + 0.5) * b, (y - y0 + 0.54) * b);
        }
      }
    }

    // Grid: fine lines each cell, heavier every 10.
    if (b >= 8) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = this.gridInk.fine;
      ctx.beginPath();
      for (let x = x0; x <= x1; x++) {
        if (x % 10 === 0) continue;
        const px = (x - x0) * b + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, ch * b);
      }
      for (let y = y0; y <= y1; y++) {
        if (y % 10 === 0) continue;
        const py = (y - y0) * b + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(cw * b, py);
      }
      ctx.stroke();
    }
    ctx.lineWidth = b >= 22 ? 2 : 1;
    ctx.strokeStyle = this.gridInk.major;
    ctx.beginPath();
    const off = ctx.lineWidth === 2 ? 0 : 0.5;
    for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
      const px = (x - x0) * b + off;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, ch * b);
    }
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) {
      const py = (y - y0) * b + off;
      ctx.moveTo(0, py);
      ctx.lineTo(cw * b, py);
    }
    ctx.stroke();

    const tile: Tile = { bucket, x0, y0, x1, y1, canvas, pixels: cw * ch * b * b };
    this.tiles.set(this.key(bucket, x0, y0), tile);
    this.cachePixels += tile.pixels;
    for (const [k, t] of this.tiles) {
      if (this.cachePixels <= CACHE_BUDGET_PX) break;
      if (t !== tile) this.dropTile(k, t);
    }
    return tile;
  }
}
