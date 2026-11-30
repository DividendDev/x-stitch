import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  constrain,
  fitTo,
  panBy,
  screenToCell,
  zoomAt,
  type Viewport,
} from '../../core/view/viewport';
import { PointerInput } from '../input/PointerInput';
import { PatternRenderer, type RenderModel, type RenderOptions } from './renderer';

export interface Cell {
  x: number;
  y: number;
  /** Exact position in cell units (for hit-testing lines). */
  fx?: number;
  fy?: number;
}

/** Marking callbacks in cell coordinates (may be outside the grid). */
export interface MarkHandlers {
  start(c: Cell): void;
  move(c: Cell): void;
  end(): void;
  cancel(): void;
  fill(c: Cell): void;
}

export interface PatternCanvasHandle {
  fit(): void;
  zoomBy(factor: number): void;
  invalidate(indices: ArrayLike<number>): void;
  overlayChanged(): void;
  paletteChanged(): void;
  hoveredCell(): Cell | null;
  view(): Viewport;
  /** Centre the view on a cell (zooming in if far out) and flash it. */
  showCell(x: number, y: number): void;
}

interface Props {
  model: RenderModel;
  options: RenderOptions;
  marking?: MarkHandlers | null;
  fingerMarking?: boolean;
  className?: string;
  /** Called (throttled to frames) when the zoom level changes. */
  onScale?(scale: number): void;
  /** Called whenever the view moves (pan or zoom). */
  onView?(view: Viewport): void;
}

export const PatternCanvas = forwardRef<PatternCanvasHandle, Props>(function PatternCanvas(
  { model, options, marking, fingerMarking = false, className, onScale, onView },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<PatternRenderer | null>(null);
  const viewRef = useRef<Viewport>({ scale: 1, x: 0, y: 0 });
  const sizeRef = useRef({ w: 1, h: 1 });
  const modelRef = useRef(model);
  const fittedFor = useRef<string>('');
  const hoverRef = useRef<Cell | null>(null);
  const live = useRef({ marking, fingerMarking, onScale, onView });
  live.current = { marking, fingerMarking, onScale, onView };

  const apply = (v: Viewport) => {
    const m = modelRef.current;
    const { w, h } = sizeRef.current;
    const next = constrain(v, m.width, m.height, w, h);
    const scaleChanged = next.scale !== viewRef.current.scale;
    viewRef.current = next;
    rendererRef.current?.setViewport(next);
    if (scaleChanged) live.current.onScale?.(next.scale);
    live.current.onView?.(next);
  };
  const fit = () => {
    const m = modelRef.current;
    const { w, h } = sizeRef.current;
    apply(fitTo(m.width, m.height, w, h, Math.min(32, Math.min(w, h) * 0.06)));
  };

  useImperativeHandle(ref, () => ({
    fit,
    zoomBy(f) {
      const { w, h } = sizeRef.current;
      apply(zoomAt(viewRef.current, f, w / 2, h / 2));
    },
    invalidate: (idx) => rendererRef.current?.invalidateCells(idx),
    overlayChanged: () => rendererRef.current?.overlayChanged(),
    paletteChanged: () => rendererRef.current?.paletteChanged(),
    hoveredCell: () => hoverRef.current,
    view: () => viewRef.current,
    showCell(x, y) {
      const { w, h } = sizeRef.current;
      const v = viewRef.current;
      const scale = Math.max(v.scale, 14);
      apply({ scale, x: w / 2 - (x + 0.5) * scale, y: h / 2 - (y + 0.5) * scale });
      rendererRef.current?.flashCell(x, y);
    },
  }));

  // Renderer + input lifetime.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const renderer = new PatternRenderer(canvas);
    rendererRef.current = renderer;
    const toCell = (x: number, y: number): Cell => {
      const v = viewRef.current;
      return { ...screenToCell(v, x, y), fx: (x - v.x) / v.scale, fy: (y - v.y) / v.scale };
    };
    // Touch has no hover: follow the finger so the crosshair and rulers track it.
    const touched = (c: Cell) => {
      hoverRef.current = c;
      renderer.setHover(c);
      return c;
    };

    const input = new PointerInput(
      wrap,
      {
        markStart: (x, y) => live.current.marking?.start(touched(toCell(x, y))),
        markMove: (x, y) => live.current.marking?.move(touched(toCell(x, y))),
        markEnd: () => live.current.marking?.end(),
        markCancel: () => live.current.marking?.cancel(),
        fill: (x, y) => live.current.marking?.fill(toCell(x, y)),
        pan: (dx, dy) => apply(panBy(viewRef.current, dx, dy)),
        zoom: (f, cx, cy) => apply(zoomAt(viewRef.current, f, cx, cy)),
        hover: (p) => {
          const c = p ? toCell(p.x, p.y) : null;
          hoverRef.current = c;
          renderer.setHover(live.current.marking ? c : null);
        },
      },
      {
        canMark: () => !!live.current.marking,
        fingerMarking: () => !!live.current.fingerMarking,
      },
    );

    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      const prev = sizeRef.current;
      sizeRef.current = { w: r.width, h: r.height };
      renderer.resize(r.width, r.height, window.devicePixelRatio || 1);
      if (prev.w <= 1 || fittedFor.current === '') fit();
      else {
        // Keep the centre steady when the layout changes (rotation, panels).
        const v = viewRef.current;
        apply({ ...v, x: v.x + (r.width - prev.w) / 2, y: v.y + (r.height - prev.h) / 2 });
      }
    });
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      input.destroy();
      renderer.destroy();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    modelRef.current = model;
    const r = rendererRef.current!;
    r.setModel(model);
    const dims = `${model.width}x${model.height}`;
    if (fittedFor.current !== dims) {
      fittedFor.current = dims;
      if (sizeRef.current.w > 1) fit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  useEffect(() => {
    rendererRef.current?.setOptions(options);
  }, [options]);

  return (
    <div ref={wrapRef} className={`pattern-canvas ${className ?? ''}`}>
      <canvas ref={canvasRef} />
    </div>
  );
});
