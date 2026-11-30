/** Minimal RGBA raster, structurally compatible with DOM ImageData. */
export interface RasterImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}
