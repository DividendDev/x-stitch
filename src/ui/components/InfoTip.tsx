import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * A small "i" button explaining a setting. Opens on hover with a mouse, on tap
 * with a finger or Pencil (iPad has no hover), and on keyboard focus. The
 * bubble spans the width of the enclosing `.field`, so it never runs off the panel.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        pinned.current = false;
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        pinned.current = false;
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <span className="infotip" ref={ref}>
      <button
        type="button"
        className={`infotip-btn ${open ? 'on' : ''}`}
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && !pinned.current && setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => !pinned.current && setOpen(false)}
        onClick={(e) => {
          // A click (tap, or mouse click on an already-open tip) pins or unpins it.
          e.preventDefault();
          pinned.current = !pinned.current;
          setOpen(pinned.current);
        }}
      >
        i
      </button>
      {open && (
        <span className="infotip-bubble" role="tooltip" id={id}>
          {children}
        </span>
      )}
    </span>
  );
}
