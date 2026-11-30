/// <reference lib="webworker" />
import {
  convertImage,
  type ConvertResult,
  type ConvertSettings,
  type ConvertStage,
} from '../core/pipeline';
import type { RasterImage } from '../core/image/raster';

export type ConvertRequest = { id: number; image: RasterImage; settings: ConvertSettings };
export type ConvertResponse =
  | { id: number; type: 'stage'; stage: ConvertStage }
  | { id: number; type: 'done'; result: ConvertResult }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (e: MessageEvent<ConvertRequest>) => {
  const { id, image, settings } = e.data;
  try {
    const result = convertImage(image, settings, undefined, (stage) =>
      ctx.postMessage({ id, type: 'stage', stage } satisfies ConvertResponse),
    );
    ctx.postMessage({ id, type: 'done', result } satisfies ConvertResponse, [result.cells.buffer]);
  } catch (err) {
    ctx.postMessage({ id, type: 'error', message: String(err) } satisfies ConvertResponse);
  }
};
