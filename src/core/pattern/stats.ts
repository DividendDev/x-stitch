import { EMPTY } from './model';

export function countByColour(cells: Uint16Array, paletteSize: number): Uint32Array {
  const counts = new Uint32Array(paletteSize);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c !== EMPTY && c < paletteSize) counts[c]++;
  }
  return counts;
}

export function stitchCount(cells: Uint16Array): number {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] !== EMPTY) n++;
  return n;
}

export const CM_PER_INCH = 2.54;

export function finishedSizeCm(width: number, height: number, fabricCount: number) {
  return {
    width: (width / fabricCount) * CM_PER_INCH,
    height: (height / fabricCount) * CM_PER_INCH,
  };
}

/** Length of a DMC skein in cm (8 m) and its strand count. */
export const SKEIN_LENGTH_CM = 800;
export const SKEIN_STRANDS = 6;

/**
 * Skeins for `stitches` full crosses. Each cross uses two diagonals on the front
 * plus roughly two cell edges of travel on the back: (2√2 + 2) cell widths,
 * with 20% allowance for starting/ending tails.
 */
export function skeinsNeeded(
  stitches: number,
  fabricCount: number,
  strands = 2,
  waste = 0.2,
): number {
  if (stitches <= 0) return 0;
  const cellCm = CM_PER_INCH / fabricCount;
  const perStitchCm = cellCm * (2 * Math.SQRT2 + 2) * (1 + waste);
  const usableCm = SKEIN_LENGTH_CM * Math.floor(SKEIN_STRANDS / strands);
  return (stitches * perStitchCm) / usableCm;
}

/** Whole skeins to buy (at least 1 when any stitches). */
export function skeinsToBuy(stitches: number, fabricCount: number, strands = 2): number {
  return stitches > 0
    ? Math.max(1, Math.ceil(skeinsNeeded(stitches, fabricCount, strands) - 1e-9))
    : 0;
}
