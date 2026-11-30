import { useEffect, useRef, useState } from 'react';
import type { Crop } from './image';

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
const MIN = 0.04;

/** Crop rectangle over an image; all pointer types drag edges, corners or the whole box. */
export function Cropper({
  url,
  aspect,
  crop,
  onChange,
}: {
  url: string;
  /** Image width / height. */
  aspect: number;
  crop: Crop;
  onChange(c: Crop): void;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = outerRef.current!;
    const ro = new ResizeObserver(() => {
      const pad = 32;
      const W = Math.max(1, el.clientWidth - pad * 2);
      const H = Math.max(1, el.clientHeight - pad * 2);
      setSize(W / H > aspect ? { w: H * aspect, h: H } : { w: W, h: W / aspect });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);
  const drag = useRef<{ handle: Handle; start: Crop; px: number; py: number } | null>(null);

  const begin = (handle: Handle) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, start: crop, px: e.clientX, py: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const box = boxRef.current;
    if (!d || !box) return;
    const r = box.getBoundingClientRect();
    const dx = (e.clientX - d.px) / r.width;
    const dy = (e.clientY - d.py) / r.height;
    let { x, y, w, h } = d.start;
    const hd = d.handle;
    if (hd === 'move') {
      x = clamp(x + dx, 0, 1 - w);
      y = clamp(y + dy, 0, 1 - h);
    } else {
      if (hd.includes('w')) {
        const nx = clamp(x + dx, 0, x + w - MIN);
        w += x - nx;
        x = nx;
      }
      if (hd.includes('e')) w = clamp(w + dx, MIN, 1 - x);
      if (hd.includes('n')) {
        const ny = clamp(y + dy, 0, y + h - MIN);
        h += y - ny;
        y = ny;
      }
      if (hd.includes('s')) h = clamp(h + dy, MIN, 1 - y);
    }
    onChange({ x, y, w, h });
  };
  const end = () => (drag.current = null);

  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="cropper" ref={outerRef}>
      <div
        className="cropper-box"
        ref={boxRef}
        style={{ width: size.w, height: size.h }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <img src={url} alt="" draggable={false} />
        <div
          className="crop-rect"
          style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}
          onPointerDown={begin('move')}
        >
          {(['nw', 'ne', 'sw', 'se', 'n', 's', 'e', 'w'] as const).map((h) => (
            <span key={h} className={`crop-handle ${h}`} onPointerDown={begin(h)} />
          ))}
        </div>
      </div>
    </div>
  );
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
