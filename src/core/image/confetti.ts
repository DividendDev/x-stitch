import { deltaE76Sq } from '../color/convert';
import { EMPTY } from '../pattern/model';

const NX = [-1, 0, 1, -1, 1, -1, 0, 1];
const NY = [-1, -1, -1, 0, 0, 1, 1, 1];

/**
 * Confetti cleanup: every 8-connected same-colour component with at most
 * `threshold` stitches is recoloured to the most common colour bordering it
 * (ties → closest in Lab, then lowest index). Repeats until stable.
 * threshold 0 disables. Returns a new array.
 */
export function cleanConfetti(
  cells: Uint16Array,
  width: number,
  height: number,
  threshold: number,
  paletteLab: Float64Array,
  maxPasses = 6,
): Uint16Array {
  let cur = new Uint16Array(cells);
  if (threshold <= 0) return cur;
  const n = width * height;
  const label = new Int32Array(n);
  const stack = new Int32Array(n);
  const members = new Int32Array(n);
  const tally = new Map<number, number>();

  for (let pass = 0; pass < maxPasses; pass++) {
    const next = new Uint16Array(cur);
    label.fill(-1);
    let changed = false;
    let comp = 0;
    for (let start = 0; start < n; start++) {
      if (label[start] !== -1) continue;
      const colour = cur[start];
      // Flood the component, aborting membership capture once it exceeds threshold.
      let sp = 0;
      let size = 0;
      stack[sp++] = start;
      label[start] = comp;
      while (sp > 0) {
        const p = stack[--sp];
        if (size <= threshold) members[size] = p;
        size++;
        const px = p % width;
        const py = (p - px) / width;
        for (let k = 0; k < 8; k++) {
          const qx = px + NX[k];
          const qy = py + NY[k];
          if (qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
          const q = qy * width + qx;
          if (label[q] === -1 && cur[q] === colour) {
            label[q] = comp;
            stack[sp++] = q;
          }
        }
      }
      comp++;
      if (colour === EMPTY || size > threshold) continue;

      tally.clear();
      for (let m = 0; m < size; m++) {
        const p = members[m];
        const px = p % width;
        const py = (p - px) / width;
        for (let k = 0; k < 8; k++) {
          const qx = px + NX[k];
          const qy = py + NY[k];
          if (qx < 0 || qy < 0 || qx >= width || qy >= height) continue;
          const c = cur[qy * width + qx];
          if (c === colour || c === EMPTY) continue;
          tally.set(c, (tally.get(c) ?? 0) + 1);
        }
      }
      if (tally.size === 0) continue;
      let best = -1;
      let bestCount = -1;
      let bestDist = Infinity;
      const L = paletteLab[colour * 3];
      const A = paletteLab[colour * 3 + 1];
      const B = paletteLab[colour * 3 + 2];
      for (const [c, count] of tally) {
        const d = deltaE76Sq(
          L,
          A,
          B,
          paletteLab[c * 3],
          paletteLab[c * 3 + 1],
          paletteLab[c * 3 + 2],
        );
        if (
          count > bestCount ||
          (count === bestCount && (d < bestDist || (d === bestDist && c < best)))
        ) {
          best = c;
          bestCount = count;
          bestDist = d;
        }
      }
      for (let m = 0; m < size; m++) next[members[m]] = best;
      changed = true;
    }
    cur = next;
    if (!changed) break;
  }
  return cur;
}
