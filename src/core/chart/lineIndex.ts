import type { Backstitch, Knot, PartStitch } from '../pattern/model';

/** Squared distance from point (px, py) to segment (x1, y1)–(x2, y2). */
export function segmentDistance2(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0;
  const qx = x1 + t * dx - px;
  const qy = y1 + t * dy - py;
  return qx * qx + qy * qy;
}

export interface LineHit {
  kind: 'back' | 'knot';
  /** Index into pattern.backstitches or pattern.knots. */
  index: number;
  d2: number;
}

/**
 * Coarse grid over backstitches and knots (in cell units) for viewport
 * culling and hit-testing.
 */
export class LineIndex {
  private buckets = new Map<number, { back: number[]; knot: number[] }>();
  private readonly cols: number;

  constructor(
    readonly backstitches: readonly Backstitch[] = [],
    readonly knots: readonly Knot[] = [],
    width = 0,
    private readonly cell = 32,
  ) {
    this.cols = Math.max(1, Math.ceil((width + 1) / cell));
    backstitches.forEach((b, i) => {
      for (const k of this.keysIn(
        Math.min(b.x1, b.x2),
        Math.min(b.y1, b.y2),
        Math.max(b.x1, b.x2),
        Math.max(b.y1, b.y2),
      ))
        this.bucket(k).back.push(i);
    });
    knots.forEach((n, i) => {
      for (const k of this.keysIn(n.x, n.y, n.x, n.y)) this.bucket(k).knot.push(i);
    });
  }

  get empty() {
    return this.backstitches.length === 0 && this.knots.length === 0;
  }

  /** Backstitch and knot indices whose bounds meet the rectangle (cell units). */
  query(x0: number, y0: number, x1: number, y1: number): { back: number[]; knot: number[] } {
    const back = new Set<number>();
    const knot = new Set<number>();
    for (const k of this.keysIn(x0, y0, x1, y1)) {
      const b = this.buckets.get(k);
      if (!b) continue;
      for (const i of b.back) back.add(i);
      for (const i of b.knot) knot.add(i);
    }
    return { back: [...back], knot: [...knot] };
  }

  /** Lines within `radius` cells of (x, y), nearest first. */
  hit(x: number, y: number, radius: number): LineHit[] {
    const r2 = radius * radius;
    const { back, knot } = this.query(x - radius, y - radius, x + radius, y + radius);
    const out: LineHit[] = [];
    for (const i of back) {
      const b = this.backstitches[i];
      const d2 = segmentDistance2(x, y, b.x1, b.y1, b.x2, b.y2);
      if (d2 <= r2) out.push({ kind: 'back', index: i, d2 });
    }
    for (const i of knot) {
      const n = this.knots[i];
      const d2 = (n.x - x) ** 2 + (n.y - y) ** 2;
      if (d2 <= r2) out.push({ kind: 'knot', index: i, d2 });
    }
    return out.sort((a, b) => a.d2 - b.d2);
  }

  private bucket(k: number) {
    let b = this.buckets.get(k);
    if (!b) this.buckets.set(k, (b = { back: [], knot: [] }));
    return b;
  }

  private *keysIn(x0: number, y0: number, x1: number, y1: number) {
    const c = this.cell;
    const bx0 = Math.max(0, Math.floor(x0 / c));
    const by0 = Math.max(0, Math.floor(y0 / c));
    const bx1 = Math.min(this.cols - 1, Math.floor(x1 / c));
    const by1 = Math.floor(y1 / c);
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++) yield by * this.cols + bx;
  }
}

/** Part-stitch indices grouped by the cell they're in. */
export function partialsByCell(partials: readonly PartStitch[] = [], width: number) {
  const map = new Map<number, number[]>();
  partials.forEach((p, i) => {
    const k = p.y * width + p.x;
    const list = map.get(k);
    if (list) list.push(i);
    else map.set(k, [i]);
  });
  return map;
}
