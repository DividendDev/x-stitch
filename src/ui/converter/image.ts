import type { RasterImage } from '../../core/image/raster';
import { EMPTY, type PaletteEntry } from '../../core/pattern/model';

export interface SourceImage {
  canvas: HTMLCanvasElement;
  url: string;
  name: string;
}

/** Fractional crop rectangle (0–1 of the image). */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const FULL_CROP: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** Decode a file (honouring EXIF orientation) into a canvas capped at `maxSide`. */
export async function loadImageFile(file: File, maxSide = 2048): Promise<SourceImage> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, url, name: file.name.replace(/\.[^.]+$/, '') };
}

/**
 * The picture as a file to keep with the pattern: JPEG (small) unless it has
 * transparency, which JPEG would turn black.
 */
export async function encodeSource(src: SourceImage): Promise<{ data: Blob; type: string }> {
  const { canvas } = src;
  const px = canvas
    .getContext('2d', { willReadFrequently: true })!
    .getImageData(0, 0, canvas.width, canvas.height).data;
  let opaque = true;
  for (let i = 3; i < px.length; i += 4)
    if (px[i] < 255) {
      opaque = false;
      break;
    }
  const type = opaque ? 'image/jpeg' : 'image/png';
  const data = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.92));
  if (!data) throw new Error('Could not keep the picture');
  return { data, type };
}

/** A kept picture back as a source image. */
export function loadStoredImage(data: Blob, name: string): Promise<SourceImage> {
  const ext = data.type === 'image/png' ? 'png' : 'jpg';
  return loadImageFile(new File([data], `${name}.${ext}`, { type: data.type }));
}

export function cropPixels(src: SourceImage, crop: Crop) {
  const W = src.canvas.width;
  const H = src.canvas.height;
  const x = Math.round(crop.x * W);
  const y = Math.round(crop.y * H);
  return {
    x,
    y,
    w: Math.max(1, Math.min(W - x, Math.round(crop.w * W))),
    h: Math.max(1, Math.min(H - y, Math.round(crop.h * H))),
  };
}

export function cropRaster(src: SourceImage, crop: Crop): RasterImage {
  const r = cropPixels(src, crop);
  const ctx = src.canvas.getContext('2d', { willReadFrequently: true })!;
  return ctx.getImageData(r.x, r.y, r.w, r.h);
}

/** Colour thumbnail of a chart as a PNG data URL. */
export function chartThumbnail(
  width: number,
  height: number,
  cells: Uint16Array,
  palette: PaletteEntry[],
  maxSide = 240,
  fabric: readonly number[] = [255, 253, 249],
): string {
  const small = document.createElement('canvas');
  small.width = width;
  small.height = height;
  const sctx = small.getContext('2d')!;
  const data = sctx.createImageData(width, height);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const rgb = c === EMPTY ? fabric : palette[c].rgb;
    data.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  }
  sctx.putImageData(data, 0, 0);
  const k = Math.max(1, Math.floor(maxSide / Math.max(width, height)));
  const out = document.createElement('canvas');
  out.width = width * k;
  out.height = height * k;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(small, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}
