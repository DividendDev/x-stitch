import { ciede2000 } from '../color/ciede2000';
import { linearRgbToLab, linearToSrgb, srgbToLinear, type Lab, type RGB } from '../color/convert';
import type { Thread } from './threads';
import { threadsByDistance } from './snap';

/** A colour to stitch: one thread, or two stitched together (one strand each). */
export interface Choice {
  thread: Thread;
  second?: Thread;
  rgb: RGB;
  lab: Lab;
}

/** Two threads in one needle read as the average of their colours in linear light. */
export function mixThreads(a: Thread, b: Thread): { rgb: RGB; lab: Lab } {
  const lin = [0, 1, 2].map((c) => (srgbToLinear(a.rgb[c]) + srgbToLinear(b.rgb[c])) / 2);
  const rgb = lin.map((v) => Math.round(linearToSrgb(v))) as unknown as RGB;
  return { rgb, lab: linearRgbToLab(lin[0], lin[1], lin[2]) };
}

export function choiceKey(c: Choice): string {
  const k = (t: Thread) => `${t.brand}:${t.code}`;
  if (!c.second) return k(c.thread);
  const [x, y] = [k(c.thread), k(c.second)].sort();
  return `${x}+${y}`;
}

export interface ChooseOptions {
  blends: boolean;
  /** A blend must beat the best single thread by at least this ΔE00. */
  minGain?: number;
  /** Blend partners are drawn from this many nearest single threads. */
  near?: number;
}

/** Best thread (or blend) for a target colour. */
export function chooseThread(
  lab: Lab | readonly [number, number, number],
  threads: readonly Thread[],
  opts: ChooseOptions,
): Choice & { dE: number } {
  const ranked = threadsByDistance(lab[0], lab[1], lab[2], threads);
  const best = ranked[0];
  const single = {
    thread: best.thread,
    rgb: best.thread.rgb,
    lab: best.thread.lab,
    dE: best.distance,
  };
  if (!opts.blends) return single;
  const near = ranked.slice(0, opts.near ?? 8).map((r) => r.thread);
  let top: (Choice & { dE: number }) | null = null;
  for (let i = 0; i < near.length; i++) {
    for (let j = i + 1; j < near.length; j++) {
      const m = mixThreads(near[i], near[j]);
      const dE = ciede2000(lab[0], lab[1], lab[2], m.lab[0], m.lab[1], m.lab[2]);
      if (!top || dE < top.dE) top = { thread: near[i], second: near[j], ...m, dE };
    }
  }
  return top && top.dE + (opts.minGain ?? 2) <= single.dE ? top : single;
}
