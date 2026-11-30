import { EMPTY, type ParkMarker } from '../pattern/model';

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

/** Done-state of a pattern plus incrementally maintained per-colour counts. */
export class ProgressState {
  readonly done: Uint8Array;
  readonly totalByColour: Uint32Array;
  readonly doneByColour: Uint32Array;
  totalCount = 0;
  doneCount = 0;
  parked: ParkMarker[];

  constructor(
    readonly cells: Uint16Array,
    paletteSize: number,
    done?: Uint8Array,
    parked: ParkMarker[] = [],
  ) {
    this.done = done ? new Uint8Array(done) : new Uint8Array(cells.length);
    this.totalByColour = new Uint32Array(paletteSize);
    this.doneByColour = new Uint32Array(paletteSize);
    this.parked = parked.slice();
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c === EMPTY || c >= paletteSize) {
        this.done[i] = 0;
        continue;
      }
      this.totalByColour[c]++;
      this.totalCount++;
      if (this.done[i]) {
        this.done[i] = 1;
        this.doneByColour[c]++;
        this.doneCount++;
      }
    }
  }

  isStitch(i: number): boolean {
    const c = this.cells[i];
    return c !== EMPTY && c < this.totalByColour.length;
  }

  /** Set cells to `value`; returns a change of only the cells that flipped, or null. */
  setCells(indices: ArrayLike<number>, value: 0 | 1): StitchChange | null {
    const changed: number[] = [];
    for (let k = 0; k < indices.length; k++) {
      const i = indices[k];
      if (!this.isStitch(i) || this.done[i] === value) continue;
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

  /** Apply a change forwards (redo) or backwards (undo). Returns touched cell indices. */
  apply(change: Change, backwards: boolean): ArrayLike<number> {
    if (change.kind === 'park') {
      this.parked = (backwards ? change.before : change.after).slice();
      return [];
    }
    const vals = backwards ? change.before : change.after;
    for (let k = 0; k < change.indices.length; k++) this.write(change.indices[k], vals[k]);
    return change.indices;
  }

  percent(): number {
    return this.totalCount ? (100 * this.doneCount) / this.totalCount : 0;
  }

  private write(i: number, value: number) {
    const c = this.cells[i];
    const prev = this.done[i];
    if (prev === value) return;
    this.done[i] = value;
    const d = value ? 1 : -1;
    this.doneByColour[c] += d;
    this.doneCount += d;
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
