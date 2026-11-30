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
  rgb: RGBTuple;
  symbol: string;
}

export type PatternSourceKind = 'image' | 'oxs' | 'pdf' | 'manual';

export interface Pattern {
  id: string;
  title: string;
  width: number;
  height: number;
  fabricCount: number;
  palette: PaletteEntry[];
  cells: Uint16Array;
  source: { kind: PatternSourceKind; name?: string; settings?: unknown };
  thumbnail?: string;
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
  /** Stitching sessions (see core/stats/sessions). Absent in data saved before stats existed. */
  sessions?: Session[];
  updatedAt: number;
}

export const FABRIC_COUNTS = [11, 14, 16, 18] as const;

export function emptyProgress(pattern: Pick<Pattern, 'id' | 'width' | 'height'>): Progress {
  return {
    patternId: pattern.id,
    done: new Uint8Array(pattern.width * pattern.height),
    doneCount: 0,
    parked: [],
    sessions: [],
    updatedAt: Date.now(),
  };
}

export function threadKey(t: ThreadRef): string {
  return `${t.brand}:${t.code}`;
}
