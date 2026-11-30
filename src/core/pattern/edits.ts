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

export type ColourEdit =
  | { kind: 'merge'; from: ThreadRef; into: ThreadRef }
  | { kind: 'replace'; from: ThreadRef; to: ThreadInfo };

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
    const from = cur.palette.findIndex((p) => threadKey(p.thread) === threadKey(e.from));
    if (from < 0) continue;
    if (e.kind === 'merge') {
      const into = cur.palette.findIndex((p) => threadKey(p.thread) === threadKey(e.into));
      if (into >= 0) cur = mergeColours(cur, from, into);
    } else {
      cur = replaceThread(cur, from, e.to);
    }
  }
  return cur;
}
