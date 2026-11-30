import type { ThreadRef } from '../pattern/model';
import type { RawThread } from './threads';

/**
 * A thread brand's colour chart as stored on the device (built-in charts are
 * bundled; others are imported from a thread pack or CSV).
 */
export interface ThreadChartData {
  /** Brand id used in ThreadRef.brand, e.g. 'Luca-S'. */
  id: string;
  name: string;
  threads: RawThread[];
  /** Official equivalents in other brands, keyed by this brand's code. */
  equivalents?: Record<string, ThreadRef[]>;
  /** Set when colours are borrowed from another brand's equivalents (e.g. Dimensions → DMC). */
  derivedFrom?: string;
  source: 'builtin' | 'pack' | 'csv';
  updatedAt: number;
}
