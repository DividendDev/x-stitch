import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Viewport } from '../../core/view/viewport';

export interface CompareOverlayHandle {
  setView(v: Viewport): void;
}

/**
 * The source photo laid exactly over the chart, shown left of a draggable
 * divider so the conversion can be compared with the original.
 */
export const CompareOverlay = forwardRef<
  CompareOverlayHandle,
  { url: string; width: number; height: number; view: Viewport | null }
>(function CompareOverlay({ url, width, height, view }, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [split, setSplit] = useState(0.5);
  // The canvas's latest view. The `view` prop is only a starting point: it is read
  // at render time, so after a size change it is older than what the canvas has
  // since reported.
  const last = useRef<Viewport | null>(view);

  const place = (v: Viewport) => {
    last.current = v;
    const el = img.current;
    if (!el) return;
    el.style.transform = `translate(${v.x}px, ${v.y}px)`;
    el.style.width = `${width * v.scale}px`;
    el.style.height = `${height * v.scale}px`;
  };
  useImperativeHandle(ref, () => ({ setView: place }));
  useEffect(() => {
    if (last.current) place(last.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, width, height]);

  const drag = (e: React.PointerEvent) => {
    const el = wrap.current!;
    const r = el.getBoundingClientRect();
    setSplit(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
  };

  return (
    <div ref={wrap} className="compare">
      <div className="compare-clip" style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}>
        <img ref={img} src={url} alt="Original" draggable={false} />
      </div>
      <div
        className="compare-handle"
        style={{ left: `${split * 100}%` }}
        role="slider"
        aria-label="Compare with original"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setSplit((s) => Math.max(0, s - 0.05));
          if (e.key === 'ArrowRight') setSplit((s) => Math.min(1, s + 0.05));
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
        }}
      >
        <span />
      </div>
    </div>
  );
});
