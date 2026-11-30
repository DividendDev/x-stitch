/**
 * "Will this stitch up well?" A pattern can look fine on screen and still be
 * miserable or muddy to stitch: thousands of lone stitches, shades no one can
 * tell apart, skeins bought for a dozen stitches, or a picture blown up beyond
 * its detail. These checks flag those so they can be fixed before saving (or
 * before starting an imported pattern).
 */
import { ciede2000 } from '../color/ciede2000';
import { rgbToLab } from '../color/convert';
import { EMPTY, type RGBTuple } from './model';

export type Level = 'ok' | 'warn' | 'bad';

export interface QualityIssue {
  id: 'confetti' | 'similar' | 'rare' | 'upscaled';
  level: Exclude<Level, 'ok'>;
  title: string;
  detail: string;
  fix: string;
}

export interface QualityReport {
  level: Level;
  issues: QualityIssue[];
  stitches: number;
  /** Share of stitches with no same-colour neighbour (0–1). */
  lonePct: number;
  /** Pairs of colours hard to tell apart once stitched. */
  similarPairs: number;
  /** Those pairs as palette indices, closest first. */
  similar: SimilarPair[];
  /** Colours with very few stitches. */
  rareColours: number;
  /** Those colours as palette indices. */
  rare: number[];
}

export interface SimilarPair {
  a: number;
  b: number;
  /** CIEDE2000 between them. */
  dE: number;
}

export interface QualityInput {
  width: number;
  height: number;
  cells: Uint16Array;
  palette: readonly { rgb: RGBTuple | readonly number[] }[];
  /** Pixels of the picture the chart was made from, if any. */
  source?: { width: number; height: number };
}

/** Lone stitches: above this share it is fiddly, above the second it is a mess. */
export const LONE_WARN = 0.08;
export const LONE_BAD = 0.18;
/** CIEDE2000 under which two threads read as the same colour in stitches. */
export const SIMILAR_DE = 3;
/** A colour is rare below this many stitches (or 0.1 % of the pattern, if more). */
export const RARE_STITCHES = 15;

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 1 for each stitch whose 8 neighbours are all other colours (or fabric). */
export function loneStitchMask(cells: Uint16Array, width: number, height: number): Uint8Array {
  const mask = new Uint8Array(cells.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = cells[y * width + x];
      if (c === EMPTY) continue;
      let alone = true;
      for (let dy = -1; dy <= 1 && alone; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if ((dx || dy) && xx >= 0 && xx < width && cells[yy * width + xx] === c) {
            alone = false;
            break;
          }
        }
      }
      if (alone) mask[y * width + x] = 1;
    }
  }
  return mask;
}

export function countLoneStitches(cells: Uint16Array, width: number, height: number): number {
  let n = 0;
  for (const v of loneStitchMask(cells, width, height)) n += v;
  return n;
}

/** 1 for each stitch of one of the given palette colours. */
export function colourMask(cells: Uint16Array, colours: Iterable<number>): Uint8Array {
  const want = new Set(colours);
  const mask = new Uint8Array(cells.length);
  for (let i = 0; i < cells.length; i++) if (want.has(cells[i])) mask[i] = 1;
  return mask;
}

export function checkQuality(input: QualityInput): QualityReport {
  const { width, height, cells, palette } = input;
  const counts = new Uint32Array(palette.length);
  let stitches = 0;
  for (const c of cells)
    if (c !== EMPTY && c < counts.length) {
      counts[c]++;
      stitches++;
    }
  const issues: QualityIssue[] = [];

  // 1. Confetti.
  const lonePct = stitches ? countLoneStitches(cells, width, height) / stitches : 0;
  if (lonePct >= LONE_WARN)
    issues.push({
      id: 'confetti',
      level: lonePct >= LONE_BAD ? 'bad' : 'warn',
      title: `${pct(lonePct)} of stitches stand alone`,
      detail:
        'Lone stitches each need their own thread start, so they are slow, and from a distance they look speckled rather than smooth.',
      fix: 'Raise Cleanup, turn off Dither, or allow fewer colours.',
    });

  // 2. Shades too close to tell apart.
  const used = [...counts.keys()].filter((i) => counts[i] > 0);
  const labs = used.map((i) => rgbToLab(palette[i].rgb[0], palette[i].rgb[1], palette[i].rgb[2]));
  const similar: SimilarPair[] = [];
  for (let a = 0; a < labs.length; a++)
    for (let b = a + 1; b < labs.length; b++) {
      const [p, q] = [labs[a], labs[b]];
      const dE = ciede2000(p[0], p[1], p[2], q[0], q[1], q[2]);
      if (dE < SIMILAR_DE) similar.push({ a: used[a], b: used[b], dE });
    }
  similar.sort((x, y) => x.dE - y.dE);
  const similarPairs = similar.length;
  if (similarPairs >= 3)
    issues.push({
      id: 'similar',
      level: 'warn',
      title: `${similarPairs} pairs of colours look almost the same`,
      detail:
        'Threads this close are hard to tell apart on the skein and in the finished piece, so they add cost without adding detail.',
      fix: 'Allow fewer colours, or merge look-alikes in the thread list.',
    });

  // 3. Colours bought for a handful of stitches.
  const rareLimit = Math.max(RARE_STITCHES, Math.round(stitches * 0.001));
  const rare = used.filter((i) => counts[i] < rareLimit);
  const rareColours = rare.length;
  if (rareColours >= 3)
    issues.push({
      id: 'rare',
      level: rareColours >= Math.max(6, used.length / 4) ? 'bad' : 'warn',
      title: `${rareColours} colours are used for fewer than ${rareLimit} stitches`,
      detail: 'Each is a skein to buy and a thread to change for very little effect.',
      fix: 'Raise Cleanup or allow fewer colours, or merge them into a neighbour.',
    });

  // 4. Picture smaller than the chart: detail is invented, edges go soft or blocky.
  if (input.source) {
    const scale = Math.min(input.source.width / width, input.source.height / height);
    if (scale < 1)
      issues.push({
        id: 'upscaled',
        level: scale < 0.6 ? 'bad' : 'warn',
        title: 'The picture is smaller than the pattern',
        detail: `It has about ${Math.round(scale * 100)}% of the detail the pattern needs, so edges will look soft or blocky.`,
        fix: 'Use a larger picture, crop less, or make the pattern narrower.',
      });
  }

  const level: Level = issues.some((i) => i.level === 'bad')
    ? 'bad'
    : issues.length
      ? 'warn'
      : 'ok';
  return { level, issues, stitches, lonePct, similarPairs, similar, rareColours, rare };
}
