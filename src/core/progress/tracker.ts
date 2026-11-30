import { EMPTY, type ParkMarker } from '../pattern/model';

/**
 * Stitch changes use *item* indices: full cells first (0..cells.length), then
 * part stitches, backstitches and knots, in that order. See ProgressState.
 */
export interface StitchChange {
  kind: 'stitch';
  indices: Uint32Array;
  before: Uint8Array;
  after: Uint8Array;
}

export interface ParkChange {
  kind: 'park';
  before: ParkMarker[];
  after: ParkMarker[];
}

export type Change = StitchChange | ParkChange;

export type ItemKind = 'full' | 'part' | 'back' | 'knot';

/** The non-cell stitch layers of a pattern and their saved done flags. */
export interface StitchLayers {
  partials?: readonly { palette: number }[];
  backstitches?: readonly { palette: number }[];
  knots?: readonly { palette: number }[];
  partialsDone?: Uint8Array;
  backDone?: Uint8Array;
  knotsDone?: Uint8Array;
}

/**
 * Done-state of a pattern plus incrementally maintained counts.
 *
 * Every stitch is an *item* in one flat array: full cells, then part
 * stitches, backstitches, then knots. `done`, `partialsDone`, `backDone`
 * and `knotsDone` are views into that one array, so a single change and
 * history type covers all of them.
 */
export class ProgressState {
  /** Done flags for every item. */
  readonly items: Uint8Array;
  /** Palette index per item (EMPTY for no stitch). */
  readonly colour: Uint16Array;
  readonly done: Uint8Array;
  readonly partialsDone: Uint8Array;
  readonly backDone: Uint8Array;
  readonly knotsDone: Uint8Array;
  /** First item index of each layer. */
  readonly partStart: number;
  readonly backStart: number;
  readonly knotStart: number;

  /** Per colour, every item (crosses, part stitches, backstitch, knots). */
  readonly totalByColour: Uint32Array;
  readonly doneByColour: Uint32Array;
  /** Per colour, cross stitches only (full and part). */
  readonly crossTotalByColour: Uint32Array;
  readonly crossDoneByColour: Uint32Array;
  /** Cross stitches: full and part stitches. */
  totalCount = 0;
  doneCount = 0;
  backTotal = 0;
  backDoneCount = 0;
  knotTotal = 0;
  knotDoneCount = 0;
  parked: ParkMarker[];

  constructor(
    readonly cells: Uint16Array,
    paletteSize: number,
    done?: Uint8Array,
    parked: ParkMarker[] = [],
    layers: StitchLayers = {},
  ) {
    const P = layers.partials?.length ?? 0;
    const B = layers.backstitches?.length ?? 0;
    const K = layers.knots?.length ?? 0;
    const N = cells.length;
    this.partStart = N;
    this.backStart = N + P;
    this.knotStart = N + P + B;
    const total = N + P + B + K;
    this.items = new Uint8Array(total);
    this.colour = new Uint16Array(total);
    this.colour.set(cells, 0);
    layers.partials?.forEach((p, k) => (this.colour[N + k] = p.palette));
    layers.backstitches?.forEach((p, k) => (this.colour[this.backStart + k] = p.palette));
    layers.knots?.forEach((p, k) => (this.colour[this.knotStart + k] = p.palette));
    const copy = (src: Uint8Array | undefined, at: number, n: number) => {
      if (src) this.items.set(src.subarray(0, n), at);
    };
    copy(done, 0, N);
    copy(layers.partialsDone, N, P);
    copy(layers.backDone, this.backStart, B);
    copy(layers.knotsDone, this.knotStart, K);
    this.done = this.items.subarray(0, N);
    this.partialsDone = this.items.subarray(N, this.backStart);
    this.backDone = this.items.subarray(this.backStart, this.knotStart);
    this.knotsDone = this.items.subarray(this.knotStart, total);

    this.totalByColour = new Uint32Array(paletteSize);
    this.doneByColour = new Uint32Array(paletteSize);
    this.crossTotalByColour = new Uint32Array(paletteSize);
    this.crossDoneByColour = new Uint32Array(paletteSize);
    this.parked = parked.slice();
    for (let i = 0; i < total; i++) {
      const c = this.colour[i];
      if (c === EMPTY || c >= paletteSize) {
        this.items[i] = 0;
        continue;
      }
      const d = this.items[i] ? 1 : 0;
      this.items[i] = d;
      this.totalByColour[c]++;
      this.doneByColour[c] += d;
      if (i < this.backStart) {
        this.crossTotalByColour[c]++;
        this.crossDoneByColour[c] += d;
      }
      this.count(i, 1, d);
    }
  }

  get itemCount() {
    return this.items.length;
  }

  kindOf(i: number): ItemKind {
    return i < this.partStart
      ? 'full'
      : i < this.backStart
        ? 'part'
        : i < this.knotStart
          ? 'back'
          : 'knot';
  }

  isStitch(i: number): boolean {
    const c = this.colour[i];
    return i >= 0 && i < this.items.length && c !== EMPTY && c < this.totalByColour.length;
  }

  /** Set items to `value`; returns a change of only the items that flipped, or null. */
  setCells(indices: ArrayLike<number>, value: 0 | 1): StitchChange | null {
    const changed: number[] = [];
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      if (!this.isStitch(i) || this.items[i] === value) continue;
      this.write(i, value);
      changed.push(i);
    }
    if (changed.length === 0) return null;
    return {
      kind: 'stitch',
      indices: Uint32Array.from(changed),
      before: new Uint8Array(changed.length).fill(value ? 0 : 1),
      after: new Uint8Array(changed.length).fill(value),
    };
  }

  setParked(next: ParkMarker[]): ParkChange {
    const change: ParkChange = { kind: 'park', before: this.parked, after: next.slice() };
    this.parked = change.after;
    return change;
  }

  /** Whether a change still fits this pattern (for restored history). */
  fits(change: Change): boolean {
    if (change.kind === 'park') return true;
    for (const i of change.indices) if (!this.isStitch(i)) return false;
    return true;
  }

  /** Apply a change forwards (redo) or backwards (undo). Returns touched item indices. */
  apply(change: Change, backwards: boolean): ArrayLike<number> {
    if (change.kind === 'park') {
      this.parked = (backwards ? change.before : change.after).slice();
      return [];
    }
    const vals = backwards ? change.before : change.after;
    for (let k = 0; k < change.indices.length; k++) this.write(change.indices[k], vals[k]);
    return change.indices;
  }

  /** Everything (cross stitches, backstitch and knots) done, as a percentage. */
  percent(): number {
    const total = this.totalCount + this.backTotal + this.knotTotal;
    const done = this.doneCount + this.backDoneCount + this.knotDoneCount;
    return total ? (100 * done) / total : 0;
  }

  private count(i: number, total: number, done: number) {
    if (i < this.backStart) {
      this.totalCount += total;
      this.doneCount += done;
    } else if (i < this.knotStart) {
      this.backTotal += total;
      this.backDoneCount += done;
    } else {
      this.knotTotal += total;
      this.knotDoneCount += done;
    }
  }

  private write(i: number, value: number) {
    const prev = this.items[i];
    if (prev === value) return;
    this.items[i] = value;
    const d = value ? 1 : -1;
    this.doneByColour[this.colour[i]] += d;
    if (i < this.backStart) this.crossDoneByColour[this.colour[i]] += d;
    this.count(i, 0, d);
  }
}

/** Combine sequential stitch changes into one (earliest `before`, latest `after`). */
export function mergeStitchChanges(changes: readonly StitchChange[]): StitchChange | null {
  const before = new Map<number, number>();
  const after = new Map<number, number>();
  for (const ch of changes) {
    for (let k = 0; k < ch.indices.length; k++) {
      const i = ch.indices[k];
      if (!before.has(i)) before.set(i, ch.before[k]);
      after.set(i, ch.after[k]);
    }
  }
  const idx = [...after.keys()].filter((i) => before.get(i) !== after.get(i));
  if (idx.length === 0) return null;
  return {
    kind: 'stitch',
    indices: Uint32Array.from(idx),
    before: Uint8Array.from(idx, (i) => before.get(i)!),
    after: Uint8Array.from(idx, (i) => after.get(i)!),
  };
}

/**
 * The unstitched full cell of `colour` (any colour when null) nearest the
 * point (cx, cy) in cell units, or -1 when there is none.
 */
export function nearestUndone(
  state: Pick<ProgressState, 'cells' | 'done'>,
  width: number,
  colour: number | null,
  cx: number,
  cy: number,
  paletteSize = Infinity,
): number {
  const { cells, done } = state;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (done[i] || c === EMPTY || c >= paletteSize || (colour !== null && c !== colour)) continue;
    const x = i % width;
    const y = (i - x) / width;
    const d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

// ---- History persistence ------------------------------------------------------

/** Changes touching more items than this aren't kept across reloads. */
const MAX_SAVED_ITEMS = 20_000;

type SavedChange =
  { k: 's'; i: number[]; b: string; a: string } | { k: 'p'; b: ParkMarker[]; a: ParkMarker[] };

/**
 * Serialise the most recent changes (oldest first) for the history table.
 * Stops at the first change that is too large, since undo must be contiguous.
 */
export function encodeHistory(past: readonly Change[], limit = 300): string {
  const out: SavedChange[] = [];
  for (let k = past.length - 1; k >= 0 && out.length < limit; k--) {
    const c = past[k];
    if (c.kind === 'park') out.push({ k: 'p', b: c.before, a: c.after });
    else if (c.indices.length > MAX_SAVED_ITEMS) break;
    else out.push({ k: 's', i: Array.from(c.indices), b: c.before.join(''), a: c.after.join('') });
  }
  return JSON.stringify({ v: 1, past: out.reverse() });
}

export function decodeHistory(json: string): Change[] {
  try {
    const data = JSON.parse(json) as { v: number; past: SavedChange[] };
    if (data.v !== 1 || !Array.isArray(data.past)) return [];
    return data.past.map((c): Change => {
      if (c.k === 'p') return { kind: 'park', before: c.b, after: c.a };
      const bits = (s: string) => Uint8Array.from(s, (ch) => (ch === '1' ? 1 : 0));
      return {
        kind: 'stitch',
        indices: Uint32Array.from(c.i),
        before: bits(c.b),
        after: bits(c.a),
      };
    });
  } catch {
    return [];
  }
}
