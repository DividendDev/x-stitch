import type { ConvertResult, ConvertSettings, ConvertStage } from '../core/pipeline';
import type { RasterImage } from '../core/image/raster';
import type { ConvertRequest, ConvertResponse, WorkerThread } from './convert.worker';

export type { WorkerThread };

export class CancelledError extends Error {
  constructor() {
    super('cancelled');
  }
}

/**
 * Runs conversions in a Web Worker. Latest call wins: starting a new job
 * terminates any job still running so slider drags stay responsive.
 */
export class ConvertClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending: { id: number; reject: (e: Error) => void } | null = null;

  convert(
    image: RasterImage,
    settings: ConvertSettings,
    threads?: WorkerThread[],
    onStage?: (s: ConvertStage) => void,
  ): Promise<ConvertResult> {
    if (this.pending) {
      this.pending.reject(new CancelledError());
      this.pending = null;
      this.worker?.terminate();
      this.worker = null;
    }
    const worker = (this.worker ??= new Worker(new URL('./convert.worker.ts', import.meta.url), {
      type: 'module',
    }));
    const id = this.nextId++;
    return new Promise<ConvertResult>((resolve, reject) => {
      this.pending = { id, reject };
      worker.onmessage = (e: MessageEvent<ConvertResponse>) => {
        const msg = e.data;
        if (msg.id !== id) return;
        if (msg.type === 'stage') onStage?.(msg.stage);
        else {
          this.pending = null;
          if (msg.type === 'done') resolve(msg.result);
          else reject(new Error(msg.message));
        }
      };
      worker.onerror = (e) => {
        this.pending = null;
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(e.message || 'Worker failed'));
      };
      // Copy the pixels so the caller keeps its buffer.
      const copy = {
        width: image.width,
        height: image.height,
        data: new Uint8ClampedArray(image.data),
      };
      const req: ConvertRequest = { id, image: copy, settings, threads };
      worker.postMessage(req, [copy.data.buffer]);
    });
  }

  dispose() {
    this.pending?.reject(new CancelledError());
    this.pending = null;
    this.worker?.terminate();
    this.worker = null;
  }
}
