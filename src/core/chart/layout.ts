export interface ChartPage {
  index: number;
  col: number;
  row: number;
  /** Cell range [x0, x1) × [y0, y1). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Split a grid into pages of at most perX×perY cells. Neighbouring pages share
 * `overlap` rows/columns so the stitcher can line them up.
 */
export function paginate(
  width: number,
  height: number,
  perX: number,
  perY: number,
  overlap: number,
): { cols: number; rows: number; pages: ChartPage[] } {
  if (overlap >= perX || overlap >= perY) throw new Error('paginate: overlap too large');
  const stepX = perX - overlap;
  const stepY = perY - overlap;
  const cols = width <= perX ? 1 : 1 + Math.ceil((width - perX) / stepX);
  const rows = height <= perY ? 1 : 1 + Math.ceil((height - perY) / stepY);
  const pages: ChartPage[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = col * stepX;
      const y0 = row * stepY;
      pages.push({
        index: pages.length,
        col,
        row,
        x0,
        y0,
        x1: Math.min(width, x0 + perX),
        y1: Math.min(height, y0 + perY),
      });
    }
  }
  return { cols, rows, pages };
}
