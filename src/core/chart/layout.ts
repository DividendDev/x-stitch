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
 * `overlap` rows/columns so the stitcher can line them up. Pages in a row (or
 * column) get equal spans, so there is never a sliver page at the edge.
 */
export function paginate(
  width: number,
  height: number,
  perX: number,
  perY: number,
  overlap: number,
): { cols: number; rows: number; pages: ChartPage[] } {
  if (overlap >= perX || overlap >= perY) throw new Error('paginate: overlap too large');
  const cols = width <= perX ? 1 : Math.ceil((width - overlap) / (perX - overlap));
  const rows = height <= perY ? 1 : Math.ceil((height - overlap) / (perY - overlap));
  const spanX = cols === 1 ? width : Math.ceil((width + (cols - 1) * overlap) / cols);
  const spanY = rows === 1 ? height : Math.ceil((height + (rows - 1) * overlap) / rows);
  const stepX = spanX - overlap;
  const stepY = spanY - overlap;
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
        x1: col === cols - 1 ? width : x0 + spanX,
        y1: row === rows - 1 ? height : y0 + spanY,
      });
    }
  }
  return { cols, rows, pages };
}
