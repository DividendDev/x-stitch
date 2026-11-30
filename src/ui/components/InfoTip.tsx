import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/** Delay before a hovered tip opens (so passing the mouse over doesn't flash it) and closes. */
const OPEN_MS = 120;
const CLOSE_MS = 220;

/**
 * A small "i" button explaining a setting.
 *  - Mouse: opens while hovering the "i" or the bubble itself; a click keeps it
 *    open until you click it again or anywhere else.
 *  - Finger or Pencil: a tap opens it, another tap (or a tap elsewhere) closes it.
 *  - Keyboard: opens while focused; Escape closes.
 * The bubble spans the width of the setting it belongs to, so it never runs off the panel.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastPointer = useRef<string>('mouse');
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  const later = (fn: () => void, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(fn, ms);
  };
  const close = () => {
    clearTimeout(timer.current);
    setPinned(false);
    setOpen(false);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const isMouse = (e: React.PointerEvent) => e.pointerType === 'mouse';

  return (
    <span
      className="infotip"
      ref={ref}
      onPointerEnter={(e) => {
        if (isMouse(e)) later(() => setOpen(true), open ? 0 : OPEN_MS);
      }}
      onPointerLeave={(e) => {
        if (isMouse(e) && !pinned) later(() => setOpen(false), CLOSE_MS);
      }}
    >
      <button
        type="button"
        className={`infotip-btn ${open ? 'on' : ''}`}
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
        }}
        onFocus={(e) => {
          // Keyboard focus only; a click also focuses the button but is handled below.
          if (e.currentTarget.matches(':focus-visible')) setOpen(true);
        }}
        onBlur={() => {
          if (!pinned) setOpen(false);
        }}
        onClick={(e) => {
          // Inside a <summary>, don't open or close the section.
          e.preventDefault();
          e.stopPropagation();
          clearTimeout(timer.current);
          if (lastPointer.current === 'mouse' && e.detail > 0) {
            // Hover already showed it: a click keeps it; a second click puts it away.
            if (pinned) close();
            else {
              setPinned(true);
              setOpen(true);
            }
          } else if (open) close();
          else {
            setPinned(true);
            setOpen(true);
          }
          lastPointer.current = 'mouse';
        }}
      >
        i
      </button>
      {open && (
        <span className={`infotip-bubble ${pinned ? '' : 'hover'}`} role="tooltip" id={id}>
          {children}
        </span>
      )}
    </span>
  );
}
