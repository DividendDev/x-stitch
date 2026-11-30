import { EMPTY } from '../pattern/model';

/**
 * Indices of the 4-connected same-colour region containing (x, y). Unstitched
 * cells form no region unless `includeEmpty` is set.
 */
export function floodRegion(
  cells: Uint16Array,
  width: number,
  height: number,
  x: number,
  y: number,
  includeEmpty = false,
): Uint32Array {
  if (x < 0 || y < 0 || x >= width || y >= height) return new Uint32Array(0);
  const start = y * width + x;
  const colour = cells[start];
  if (colour === EMPTY && !includeEmpty) return new Uint32Array(0);
  const seen = new Uint8Array(cells.length);
  const out: number[] = [];
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const p = stack.pop()!;
    out.push(p);
    const px = p % width;
    const py = (p - px) / width;
    const visit = (q: number) => {
      if (!seen[q] && cells[q] === colour) {
        seen[q] = 1;
        stack.push(q);
      }
    };
    if (px > 0) visit(p - 1);
    if (px < width - 1) visit(p + 1);
    if (py > 0) visit(p - width);
    if (py < height - 1) visit(p + width);
  }
  return Uint32Array.from(out.sort((a, b) => a - b));
}
