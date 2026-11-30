import { linearRgbToLab, linearToSrgb } from './color/convert';
import { resizeAreaAverage } from './image/resize';
import { ditherFloydSteinberg } from './image/dither';
import { cleanConfetti } from './image/confetti';
import type { RasterImage } from './image/raster';
import { kmeans } from './quantize/kmeans';
import { PaletteMatcher } from './palette/snap';
import { choiceKey, chooseThread, type Choice } from './palette/blend';
import { adjustImage, isIdentity, type Adjust } from './image/adjust';
import { DMC, type Thread } from './palette/threads';
import { countByColour } from './pattern/stats';
import { assignSymbols } from './pattern/symbols';
import type { PaletteEntry } from './pattern/model';

export interface ConvertSettings {
  width: number;
  height: number;
  maxColours: number;
  dither: boolean;
  /** Largest same-colour cluster (in stitches) to dissolve; 0 = off. */
  confetti: number;
  seed: number;
  /** Allow two-thread blends (one strand of each) when they match clearly better. */
  blends?: boolean;
  /** Photo adjustments applied before resizing. */
  adjust?: Adjust;
}

export const DEFAULT_SETTINGS: Omit<ConvertSettings, 'width' | 'height'> = {
  maxColours: 20,
  dither: false,
  confetti: 2,
  seed: 1,
};

export interface ConvertResult {
  width: number;
  height: number;
  cells: Uint16Array;
  palette: PaletteEntry[];
  counts: number[];
}

export type ConvertStage = 'resize' | 'cluster' | 'match' | 'cleanup';

/**
 * Image → pattern: area-average resize → k-means in CIELAB → snap clusters to
 * the nearest thread (CIEDE2000) → optional Floyd–Steinberg → confetti cleanup.
 * Pure and deterministic for a given seed.
 */
export function convertImage(
  img: RasterImage,
  settings: ConvertSettings,
  threads: readonly Thread[] = DMC,
  onStage?: (stage: ConvertStage) => void,
): ConvertResult {
  const { width, height } = settings;
  const n = width * height;

  onStage?.('resize');
  const source = isIdentity(settings.adjust) ? img : adjustImage(img, settings.adjust!);
  const linear = resizeAreaAverage(source, width, height);
  const lab = new Float32Array(n * 3);
  // 15-bit colour bins (5 bits/channel) for clustering; each bin keeps its mean Lab.
  const binIndex = new Int32Array(32768).fill(-1);
  const binOfPixel = new Uint32Array(n);
  const binLab: number[] = [];
  const binWeight: number[] = [];
  const keyOfPixel = new Uint32Array(n);
  for (let p = 0; p < n; p++) {
    const lr = linear[p * 3];
    const lg = linear[p * 3 + 1];
    const lb = linear[p * 3 + 2];
    const [L, A, B] = linearRgbToLab(lr, lg, lb);
    lab[p * 3] = L;
    lab[p * 3 + 1] = A;
    lab[p * 3 + 2] = B;
    const r = to8(lr);
    const g = to8(lg);
    const b = to8(lb);
    keyOfPixel[p] = (r << 16) | (g << 8) | b;
    const bin = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let bi = binIndex[bin];
    if (bi < 0) {
      bi = binIndex[bin] = binWeight.length;
      binWeight.push(0);
      binLab.push(0, 0, 0);
    }
    binWeight[bi]++;
    binLab[bi * 3] += L;
    binLab[bi * 3 + 1] += A;
    binLab[bi * 3 + 2] += B;
    binOfPixel[p] = bi;
  }
  const points = new Float64Array(binLab.length);
  for (let i = 0; i < binWeight.length; i++) {
    points[i * 3] = binLab[i * 3] / binWeight[i];
    points[i * 3 + 1] = binLab[i * 3 + 1] / binWeight[i];
    points[i * 3 + 2] = binLab[i * 3 + 2] / binWeight[i];
  }

  onStage?.('cluster');
  const maxColours = Math.max(1, Math.min(settings.maxColours, threads.length));
  const km = kmeans(points, binWeight, maxColours, settings.seed);

  onStage?.('match');
  const chosen: Choice[] = [];
  const chosenKeys = new Set<string>();
  for (let c = 0; c < km.k; c++) {
    const choice = chooseThread(
      [km.centroids[c * 3], km.centroids[c * 3 + 1], km.centroids[c * 3 + 2]],
      threads,
      { blends: !!settings.blends },
    );
    const key = choiceKey(choice);
    if (!chosenKeys.has(key)) {
      chosenKeys.add(key);
      chosen.push(choice);
    }
  }
  const paletteLab = new Float64Array(chosen.length * 3);
  chosen.forEach((t, i) => paletteLab.set(t.lab, i * 3));
  const matcher = new PaletteMatcher(chosen.map((t) => t.lab));

  let cells: Uint16Array;
  if (settings.dither) {
    cells = ditherFloydSteinberg(lab, width, height, paletteLab, (L, A, B) =>
      matcher.nearest(L, A, B),
    );
  } else {
    cells = new Uint16Array(n);
    const memo = new Map<number, number>();
    for (let p = 0; p < n; p++) {
      const key = keyOfPixel[p];
      let idx = memo.get(key);
      if (idx === undefined) {
        idx = matcher.nearest(lab[p * 3], lab[p * 3 + 1], lab[p * 3 + 2]);
        memo.set(key, idx);
      }
      cells[p] = idx;
    }
  }

  onStage?.('cleanup');
  cells = cleanConfetti(cells, width, height, settings.confetti, paletteLab);

  // Drop unused threads; order by stitch count (most used first) for symbol legibility.
  const counts = countByColour(cells, chosen.length);
  const order = [...chosen.keys()]
    .filter((i) => counts[i] > 0)
    .sort((a, b) => counts[b] - counts[a] || a - b);
  const remap = new Uint16Array(chosen.length);
  order.forEach((oldIdx, newIdx) => (remap[oldIdx] = newIdx));
  for (let p = 0; p < n; p++) cells[p] = remap[cells[p]];
  const symbols = assignSymbols(order.length);
  const palette: PaletteEntry[] = order.map((i, k) => {
    const { thread, second, rgb } = chosen[i];
    const entry: PaletteEntry = {
      thread: { brand: thread.brand, code: thread.code },
      name: second ? `${thread.name} + ${second.name}` : thread.name,
      rgb: [rgb[0], rgb[1], rgb[2]],
      symbol: symbols[k],
    };
    if (second)
      entry.blend = {
        thread: { brand: second.brand, code: second.code },
        name: second.name,
        rgb: [second.rgb[0], second.rgb[1], second.rgb[2]],
      };
    return entry;
  });
  return { width, height, cells, palette, counts: order.map((i) => counts[i]) };
}

function to8(linear: number): number {
  const v = Math.round(linearToSrgb(linear));
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Target height for a given stitch width, preserving aspect ratio. */
export function heightForWidth(width: number, srcW: number, srcH: number): number {
  return Math.max(1, Math.round((width * srcH) / srcW));
}
