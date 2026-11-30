import {
  EMPTY,
  threadKey,
  type Backstitch,
  type Knot,
  type PaletteEntry,
  type PartStitch,
  type RGBTuple,
  type ThreadRef,
} from './model';

/** The part of a pattern that colour edits touch. */
export interface Chart {
  width: number;
  height: number;
  palette: PaletteEntry[];
  cells: Uint16Array;
  partials?: PartStitch[];
  backstitches?: Backstitch[];
  knots?: Knot[];
}

/** Apply a palette index remap to every stitch layer. */
function remapLayers<T extends Chart>(chart: T, remap: Uint16Array): Partial<Chart> {
  const cells = new Uint16Array(chart.cells.length);
  for (let i = 0; i < cells.length; i++) {
    const c = chart.cells[i];
    cells[i] = c === EMPTY ? EMPTY : remap[c];
  }
  const out: Partial<Chart> = { cells };
  if (chart.partials)
    out.partials = chart.partials.map((p) => ({ ...p, palette: remap[p.palette] }));
  if (chart.backstitches)
    out.backstitches = chart.backstitches.map((b) => ({ ...b, palette: remap[b.palette] }));
  if (chart.knots) out.knots = chart.knots.map((k) => ({ ...k, palette: remap[k.palette] }));
  return out;
}

export interface ThreadInfo {
  brand: string;
  code: string;
  name: string;
  rgb: readonly [number, number, number];
}

/** `fromBlend`/`intoBlend` name the second thread when the entry is a blend. */
export type ColourEdit =
  | {
      kind: 'merge';
      from: ThreadRef;
      fromBlend?: ThreadRef;
      into: ThreadRef;
      intoBlend?: ThreadRef;
    }
  | { kind: 'replace'; from: ThreadRef; fromBlend?: ThreadRef; to: ThreadInfo }
  | { kind: 'unstitch'; from: ThreadRef; fromBlend?: ThreadRef };

/** The `from`/`fromBlend` fields identifying a palette entry in a ColourEdit. */
export function editRef(p: Pick<PaletteEntry, 'thread' | 'blend'>): {
  from: ThreadRef;
  fromBlend?: ThreadRef;
} {
  return p.blend ? { from: p.thread, fromBlend: p.blend.thread } : { from: p.thread };
}

/** Identity of a palette entry, including its blend partner. */
export function paletteKey(p: Pick<PaletteEntry, 'thread' | 'blend'>): string {
  return p.blend ? `${threadKey(p.thread)}+${threadKey(p.blend.thread)}` : threadKey(p.thread);
}

/** Leave every stitch of palette entry `index` unstitched (bare fabric) and drop the entry. */
export function unstitchColour<T extends Chart>(chart: T, index: number): T {
  const n = chart.palette.length;
  if (index < 0 || index >= n) throw new Error('unstitch: bad index');
  const remap = new Uint16Array(n);
  for (let i = 0, j = 0; i < n; i++) remap[i] = i === index ? EMPTY : j++;
  const layers = remapLayers(chart, remap);
  const keep = <L extends { palette: number }>(a: L[] | undefined) =>
    a?.filter((x) => x.palette !== EMPTY);
  return {
    ...chart,
    ...layers,
    partials: keep(layers.partials),
    backstitches: keep(layers.backstitches),
    knots: keep(layers.knots),
    palette: chart.palette.filter((_, i) => i !== index),
  };
}

/** The palette entry covering most of the chart's outer edge (the likely background). */
export function dominantBorderColour(chart: Chart): number | null {
  const { width: w, height: h, cells } = chart;
  const counts = new Map<number, number>();
  const add = (i: number) => {
    const c = cells[i];
    if (c !== EMPTY) counts.set(c, (counts.get(c) ?? 0) + 1);
  };
  for (let x = 0; x < w; x++) {
    add(x);
    if (h > 1) add((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    add(y * w);
    if (w > 1) add(y * w + w - 1);
  }
  let best: number | null = null;
  for (const [c, n] of counts) if (best === null || n > counts.get(best)!) best = c;
  return best;
}

/** Remove palette entry `from`, recolouring its stitches as `into`. */
export function mergeColours<T extends Chart>(chart: T, from: number, into: number): T {
  if (from === into) return chart;
  const n = chart.palette.length;
  if (from < 0 || from >= n || into < 0 || into >= n) throw new Error('merge: bad index');
  const remap = new Uint16Array(n);
  for (let i = 0, j = 0; i < n; i++) remap[i] = i === from ? 0 : j++;
  remap[from] = remap[into];
  return {
    ...chart,
    ...remapLayers(chart, remap),
    palette: chart.palette.filter((_, i) => i !== from),
  };
}

/**
 * Swap the thread of palette entry `index`. If the new thread is already in the
 * palette, the two entries are merged instead.
 */
export function replaceThread<T extends Chart>(chart: T, index: number, thread: ThreadInfo): T {
  const key = threadKey(thread);
  const existing = chart.palette.findIndex((p, i) => i !== index && threadKey(p.thread) === key);
  if (existing >= 0) return mergeColours(chart, index, existing);
  const palette = chart.palette.map((p, i) =>
    i === index
      ? {
          ...p,
          thread: { brand: thread.brand, code: thread.code },
          name: thread.name,
          rgb: [...thread.rgb] as RGBTuple,
          blend: undefined,
        }
      : p,
  );
  return { ...chart, palette };
}

/** Re-apply a list of edits by thread identity, skipping ones that no longer apply. */
export function applyEdits<T extends Chart>(chart: T, edits: readonly ColourEdit[]): T {
  let cur = chart;
  for (const e of edits) {
    const find = (thread: ThreadRef, blend?: ThreadRef) => {
      const key = paletteKey({
        thread,
        blend: blend && { thread: blend, name: '', rgb: [0, 0, 0] },
      });
      return cur.palette.findIndex((p) => paletteKey(p) === key);
    };
    const from = find(e.from, e.fromBlend);
    if (from < 0) continue;
    if (e.kind === 'merge') {
      const into = find(e.into, e.intoBlend);
      if (into >= 0) cur = mergeColours(cur, from, into);
    } else if (e.kind === 'unstitch') {
      cur = unstitchColour(cur, from);
    } else {
      cur = replaceThread(cur, from, e.to);
    }
  }
  return cur;
}

/** What a manual edit paints: an existing palette entry's thread(s), or nothing. */
export type PaintEntry = Pick<PaletteEntry, 'thread' | 'name' | 'rgb' | 'blend'>;

/**
 * Hand edits on top of a conversion, keyed by thread rather than palette
 * index so they survive re-running the conversion. Only applied at the size
 * they were made for.
 */
export interface Overrides {
  width: number;
  height: number;
  /** cell index → paletteKey, or null for unstitched. */
  cells: Map<number, string | null>;
  entries: Map<string, PaintEntry>;
}

export function emptyOverrides(width: number, height: number): Overrides {
  return { width, height, cells: new Map(), entries: new Map() };
}

/** Drop palette entries no longer used by any stitch, remapping indices. */
export function dropUnused<T extends Chart>(chart: T): T {
  const used = new Uint8Array(chart.palette.length);
  for (const c of chart.cells) if (c !== EMPTY && c < used.length) used[c] = 1;
  for (const l of [chart.partials, chart.backstitches, chart.knots])
    for (const x of l ?? []) used[x.palette] = 1;
  if (used.every((u) => u)) return chart;
  const remap = new Uint16Array(used.length);
  for (let i = 0, j = 0; i < used.length; i++) remap[i] = used[i] ? j++ : EMPTY;
  return {
    ...chart,
    ...remapLayers(chart, remap),
    palette: chart.palette.filter((_, i) => used[i]),
  };
}

export function applyOverrides<T extends Chart>(
  chart: T,
  ov: Overrides,
  nextSymbol: (used: Iterable<string>) => string,
): T {
  if (!ov.cells.size || ov.width !== chart.width || ov.height !== chart.height) return chart;
  const palette = [...chart.palette];
  const index = new Map(palette.map((p, i) => [paletteKey(p), i]));
  const cells = chart.cells.slice();
  for (const [i, key] of ov.cells) {
    if (i < 0 || i >= cells.length) continue;
    if (key === null) {
      cells[i] = EMPTY;
      continue;
    }
    let pi = index.get(key);
    if (pi === undefined) {
      const e = ov.entries.get(key);
      if (!e) continue;
      pi = palette.length;
      palette.push({ ...e, symbol: nextSymbol(palette.map((p) => p.symbol)) });
      index.set(key, pi);
    }
    cells[i] = pi;
  }
  return dropUnused({ ...chart, cells, palette });
}
