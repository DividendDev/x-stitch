import { relativeLuminance } from '../../core/color/convert';
import { EMPTY, type PaletteEntry, type ParkMarker } from '../../core/pattern/model';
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
}

export type DisplayMode = 'auto' | 'colour' | 'symbol';

export interface RenderOptions {
  mode: DisplayMode;
  focus: number | null;
}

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

const BG = '#e9e3d8';
const FABRIC: RGB = [255, 253, 249];

const DIM_TARGET: RGB = [236, 231, 223];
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
    if (opts.mode === this.opts.mode && opts.focus === this.opts.focus) return;
    this.opts = opts;
    this.repaintAll();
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

  /** Cells changed (done state): update overview pixels and drop affected tiles. */
  invalidateCells(indices: ArrayLike<number>) {
    const m = this.model;
    if (!m || indices.length === 0) return;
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
    this.fabricPx = packABGR([...(m.fabric ?? FABRIC)] as RGB);
    // Variants: 0 solid, 1 pale, 2 solid dimmed, 3 pale dimmed.
    this.fillColours = new Uint32Array(this.swatches.length * 4);
    this.swatches.forEach((s, i) => {
      this.fillColours[i * 4] = packABGR(s.solid);
      this.fillColours[i * 4 + 1] = packABGR(s.pale);
      this.fillColours[i * 4 + 2] = packABGR(mix(s.solid, DIM_TARGET, 0.82));
      this.fillColours[i * 4 + 3] = packABGR(mix(s.pale, DIM_TARGET, 0.82));
    });
  }

  private fillFor(i: number): number {
    const m = this.model!;
    const c = m.cells[i];
    if (c === EMPTY || c >= this.swatches.length) return this.fabricPx;
    const pale = m.done ? !m.done[i] : this.opts.mode === 'symbol';
    const dim = this.opts.focus !== null && this.opts.focus !== c;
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
    ctx.fillStyle = BG;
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
    ctx.fillStyle = 'rgba(60,45,30,0.08)';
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
    ctx.strokeStyle = 'rgba(60,45,30,0.45)';
    ctx.lineWidth = Math.max(1, this.dpr);
    ctx.strokeRect(ox, oy, m.width * s, m.height * s);

    this.drawOverlays(ctx, s, ox, oy);
    this.onFrame?.();
    if (needsMore) this.requestDraw();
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
    ctx.strokeStyle = 'rgba(40,30,20,0.25)';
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
    if (h && h.x >= 0 && h.y >= 0 && h.x < m.width && h.y < m.height && s >= 4) {
      ctx.strokeStyle = 'rgba(194,101,74,0.95)';
      ctx.lineWidth = Math.max(2, this.dpr * 1.5);
      ctx.strokeRect(ox + h.x * s, oy + h.y * s, s, s);
    }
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
    const focus = this.opts.focus;
    const done = m.done;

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
          ctx.strokeStyle = focus !== null && focus !== c ? 'rgba(0,0,0,0.08)' : sw.doneInk;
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
      ctx.font = `600 ${Math.round(b * 0.64)}px system-ui, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif`;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * m.width + x;
          const c = m.cells[i];
          if (c === EMPTY || (done && done[i])) continue;
          const p = m.palette[c];
          if (!p) continue;
          const dim = focus !== null && focus !== c;
          ctx.fillStyle = dim ? 'rgba(60,50,40,0.12)' : this.swatches[c].ink;
          ctx.fillText(p.symbol, (x - x0 + 0.5) * b, (y - y0 + 0.54) * b);
        }
      }
    }

    // Grid: fine lines each cell, heavier every 10.
    if (b >= 8) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(40,30,20,0.14)';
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
    ctx.strokeStyle = 'rgba(40,30,20,0.42)';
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
