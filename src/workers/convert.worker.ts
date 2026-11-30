/// <reference lib="webworker" />
import {
  convertImage,
  type ConvertResult,
  type ConvertSettings,
  type ConvertStage,
} from '../core/pipeline';
import type { RasterImage } from '../core/image/raster';
import { DMC, type Thread } from '../core/palette/threads';
import { rgbToLab } from '../core/color/convert';

/** A thread as sent to the worker (Lab is computed here). */
export interface WorkerThread {
  brand: string;
  code: string;
  name: string;
  rgb: [number, number, number];
}

export type ConvertRequest = {
  id: number;
  image: RasterImage;
  settings: ConvertSettings;
  /** Threads to convert to; DMC when absent. */
  threads?: WorkerThread[];
};
export type ConvertResponse =
  | { id: number; type: 'stage'; stage: ConvertStage }
  | { id: number; type: 'done'; result: ConvertResult }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

// Lab conversion of the thread list is cached across requests (slider drags).
let cachedKey = '';
let cachedThreads: readonly Thread[] = DMC;
function threadsFor(list: WorkerThread[] | undefined): readonly Thread[] {
  if (!list) return DMC;
  const key = list.map((t) => `${t.brand}:${t.code}:${t.rgb.join(',')}`).join('|');
  if (key !== cachedKey) {
    cachedKey = key;
    cachedThreads = list.map((t) => ({ ...t, lab: rgbToLab(t.rgb[0], t.rgb[1], t.rgb[2]) }));
  }
  return cachedThreads;
}

ctx.onmessage = (e: MessageEvent<ConvertRequest>) => {
  const { id, image, settings, threads } = e.data;
  try {
    const result = convertImage(image, settings, threadsFor(threads), (stage) =>
      ctx.postMessage({ id, type: 'stage', stage } satisfies ConvertResponse),
    );
    ctx.postMessage({ id, type: 'done', result } satisfies ConvertResponse, [result.cells.buffer]);
  } catch (err) {
    ctx.postMessage({ id, type: 'error', message: String(err) } satisfies ConvertResponse);
  }
};
