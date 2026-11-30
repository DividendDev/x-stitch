/** screen = cell * scale + offset (CSS pixels). */
export interface Viewport {
  scale: number;
  x: number;
  y: number;
}

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 96;

export function clampScale(s: number, min = MIN_SCALE, max = MAX_SCALE) {
  return Math.min(max, Math.max(min, s));
}

/** Zoom by `factor` keeping the screen point (cx, cy) fixed. */
export function zoomAt(v: Viewport, factor: number, cx: number, cy: number): Viewport {
  const scale = clampScale(v.scale * factor);
  const k = scale / v.scale;
  return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
}

export function panBy(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, x: v.x + dx, y: v.y + dy };
}

/** Fit a width×height grid inside a viewW×viewH view, centred, with padding. */
export function fitTo(
  width: number,
  height: number,
  viewW: number,
  viewH: number,
  padding = 16,
): Viewport {
  const scale = clampScale(Math.min((viewW - 2 * padding) / width, (viewH - 2 * padding) / height));
  return { scale, x: (viewW - width * scale) / 2, y: (viewH - height * scale) / 2 };
}

export function screenToCell(v: Viewport, sx: number, sy: number): { x: number; y: number } {
  return { x: Math.floor((sx - v.x) / v.scale), y: Math.floor((sy - v.y) / v.scale) };
}

/** Keep at least `margin` px of the grid on screen. */
export function constrain(
  v: Viewport,
  width: number,
  height: number,
  viewW: number,
  viewH: number,
  margin = 48,
): Viewport {
  const w = width * v.scale;
  const h = height * v.scale;
  const x = Math.min(viewW - margin, Math.max(margin - w, v.x));
  const y = Math.min(viewH - margin, Math.max(margin - h, v.y));
  return x === v.x && y === v.y ? v : { ...v, x, y };
}

/** Visible cell range [x0, x1) × [y0, y1), clipped to the grid. */
export function visibleCells(
  v: Viewport,
  width: number,
  height: number,
  viewW: number,
  viewH: number,
) {
  return {
    x0: Math.max(0, Math.floor(-v.x / v.scale)),
    y0: Math.max(0, Math.floor(-v.y / v.scale)),
    x1: Math.min(width, Math.ceil((viewW - v.x) / v.scale)),
    y1: Math.min(height, Math.ceil((viewH - v.y) / v.scale)),
  };
}
