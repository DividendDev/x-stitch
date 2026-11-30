/** Format-agnostic pattern model. See docs/ARCHITECTURE.md. */
import type { Session } from '../stats/sessions';

/** Palette index marking a cell with no stitch. */
export const EMPTY = 0xffff;

export interface ThreadRef {
  brand: string;
  code: string;
}

export type RGBTuple = [number, number, number];

export interface PaletteEntry {
  thread: ThreadRef;
  name: string;
  /** Displayed colour (for a blend: the mix of both threads). */
  rgb: RGBTuple;
  symbol: string;
  /** Second thread stitched together with `thread` (one strand of each). */
  blend?: { thread: ThreadRef; name: string; rgb: RGBTuple };
  /** Strands for cross stitches; defaults to 2 (1 + 1 for a blend). */
  strands?: number;
}

export type Corner = 'tl' | 'tr' | 'bl' | 'br';

/**
 * A stitch smaller than a full cross, in cell (x, y).
 *  - half: one diagonal, `dir` '/' (bottom-left → top-right) or '\\'.
 *  - quarter: one leg from `corner` to the centre.
 *  - threeQuarter: a half stitch plus a quarter leg; charted as the triangle
 *    with its right angle at `corner`.
 *  - petite: a small full cross filling the `corner` quadrant.
 */
export interface PartStitch {
  x: number;
  y: number;
  palette: number;
  kind: 'half' | 'quarter' | 'threeQuarter' | 'petite';
  dir?: '/' | '\\';
  corner?: Corner;
}

/** A straight line along grid points, in cell units (may be fractional). */
export interface Backstitch {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  palette: number;
}

/** French knot centred at (x, y) in cell units. */
export interface Knot {
  x: number;
  y: number;
  palette: number;
}

export interface Fabric {
  name: string;
  rgb: RGBTuple;
}

export const FABRICS: readonly Fabric[] = [
  { name: 'White', rgb: [255, 253, 249] },
  { name: 'Antique white', rgb: [246, 238, 222] },
  { name: 'Cream', rgb: [241, 231, 205] },
  { name: 'Ecru', rgb: [228, 215, 188] },
  { name: 'Light grey', rgb: [214, 212, 207] },
  { name: 'Black', rgb: [34, 32, 31] },
];
export const DEFAULT_FABRIC = FABRICS[0];

export type PatternSourceKind = 'image' | 'oxs' | 'pdf' | 'manual';

export interface Pattern {
  id: string;
  title: string;
  width: number;
  height: number;
  fabricCount: number;
  palette: PaletteEntry[];
  cells: Uint16Array;
  partials?: PartStitch[];
  backstitches?: Backstitch[];
  knots?: Knot[];
  /** Fabric colour; absent means white. */
  fabric?: Fabric;
  source: { kind: PatternSourceKind; name?: string; settings?: unknown };
  thumbnail?: string;
  /** Saved from the converter to finish later: opens there, not in the tracker. */
  draft?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ParkMarker {
  x: number;
  y: number;
  paletteIndex: number;
}

export interface Progress {
  patternId: string;
  done: Uint8Array;
  doneCount: number;
  parked: ParkMarker[];
  /** Done flags parallel to pattern.partials / backstitches / knots. */
  partialsDone?: Uint8Array;
  backDone?: Uint8Array;
  knotsDone?: Uint8Array;
  /** Stitching sessions (see core/stats/sessions). Absent in data saved before stats existed. */
  sessions?: Session[];
  updatedAt: number;
}

export const FABRIC_COUNTS = [11, 14, 16, 18] as const;

type ProgressShape = Pick<
  Pattern,
  'id' | 'width' | 'height' | 'partials' | 'backstitches' | 'knots'
>;

export function emptyProgress(pattern: ProgressShape): Progress {
  return {
    patternId: pattern.id,
    done: new Uint8Array(pattern.width * pattern.height),
    doneCount: 0,
    parked: [],
    partialsDone: new Uint8Array(pattern.partials?.length ?? 0),
    backDone: new Uint8Array(pattern.backstitches?.length ?? 0),
    knotsDone: new Uint8Array(pattern.knots?.length ?? 0),
    sessions: [],
    updatedAt: Date.now(),
  };
}

export function threadKey(t: ThreadRef): string {
  return `${t.brand}:${t.code}`;
}

/** Whether stored progress still matches the pattern's shape. */
export function progressFits(progress: Progress, pattern: ProgressShape): boolean {
  return progress.done.length === pattern.width * pattern.height;
}

/**
 * Fill in progress arrays that are missing or no longer match the pattern
 * (data from before partial stitches existed, or an edited pattern).
 */
export function normalizeProgress(progress: Progress, pattern: ProgressShape): Progress {
  const fit = (a: Uint8Array | undefined, n: number) =>
    a && a.length === n ? a : new Uint8Array(n);
  return {
    ...progress,
    partialsDone: fit(progress.partialsDone, pattern.partials?.length ?? 0),
    backDone: fit(progress.backDone, pattern.backstitches?.length ?? 0),
    knotsDone: fit(progress.knotsDone, pattern.knots?.length ?? 0),
    sessions: progress.sessions ?? [],
  };
}

/** A progress photo of the work in hand. */
export interface ProgressPhoto {
  id: string;
  patternId: string;
  takenAt: number;
  /** Percent complete when taken. */
  percent: number;
  type: string;
  data: Blob;
  /**
   * 'source': the picture the pattern was made from, kept so it can be edited
   * again. Stored with the photos so backups and sync carry it, but not shown
   * among them.
   */
  role?: 'source';
}

/** Record of a deletion, so sync can propagate it. key = 'pattern:<id>' | 'photo:<id>' | ... */
export interface Tombstone {
  key: string;
  deletedAt: number;
}
