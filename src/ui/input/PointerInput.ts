/**
 * One input abstraction for pen, touch and mouse on the pattern canvas.
 *
 *  - Pen (Apple Pencil): marks. Long-press fills a region.
 *  - Touch: pans (1 finger) and pinch-zooms (2 fingers); never marks unless
 *    finger marking is enabled, in which case 1 finger marks and 2 pan/zoom.
 *    Touches are ignored while a pen is down (palm rejection).
 *  - Mouse: left marks (Shift+click fills); middle/right drag pan; Space+left
 *    drag pans; wheel zooms around the cursor.
 *
 * Coordinates passed to handlers are CSS pixels relative to the element.
 */

export interface InputHandlers {
  markStart(x: number, y: number): void;
  markMove(x: number, y: number): void;
  markEnd(): void;
  /** Revert the stroke in progress (a second finger turned it into a pinch, or a long-press). */
  markCancel(): void;
  fill(x: number, y: number): void;
  pan(dx: number, dy: number): void;
  zoom(factor: number, cx: number, cy: number): void;
  hover(p: { x: number; y: number } | null): void;
}

export interface InputOptions {
  canMark(): boolean;
  fingerMarking(): boolean;
}

type Mode = 'idle' | 'mark' | 'pan' | 'pinch' | 'done';

interface Ptr {
  type: string;
  x: number;
  y: number;
}

const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP = 8;
const WHEEL_ZOOM_SPEED = 0.0015;
const PINCH_WHEEL_SPEED = 0.01;

export class PointerInput {
  private pointers = new Map<number, Ptr>();
  private mode: Mode = 'idle';
  private owner = -1; // pointer that owns the current mark/pan gesture
  private start = { x: 0, y: 0 };
  private longPressTimer = 0;
  private penDown = false;
  private spaceHeld = false;
  private pinch = { d: 0, cx: 0, cy: 0 };
  private readonly abort = new AbortController();

  constructor(
    private readonly el: HTMLElement,
    private readonly h: InputHandlers,
    private readonly opts: InputOptions,
  ) {
    const signal = this.abort.signal;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      passive = false,
    ) => el.addEventListener(type, fn as EventListener, { signal, passive });

    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e, false));
    on('pointercancel', (e) => this.up(e, true));
    on('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.h.hover(null);
    });
    on('wheel', (e) => this.wheel(e));
    on('contextmenu', (e) => e.preventDefault());
    on('dblclick', (e) => e.preventDefault());
    // iOS: block page pinch-zoom, double-tap zoom, callouts and selection.
    for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'selectstart'] as const) {
      el.addEventListener(t, (e) => e.preventDefault(), { signal });
    }
    el.addEventListener('touchstart', (e) => e.preventDefault(), { signal, passive: false });

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'Space' && !isTyping(e.target)) {
          this.spaceHeld = true;
          el.style.cursor = 'grab';
          e.preventDefault();
        }
      },
      { signal },
    );
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code === 'Space') {
          this.spaceHeld = false;
          el.style.cursor = '';
        }
      },
      { signal },
    );
    window.addEventListener('blur', () => (this.spaceHeld = false), { signal });
  }

  destroy() {
    clearTimeout(this.longPressTimer);
    this.abort.abort();
  }

  private local(e: PointerEvent | WheelEvent) {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent) {
    const p = this.local(e);
    const type = e.pointerType;

    if (type === 'touch' && this.penDown) return; // palm
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot be captured; tracking still works.
    }
    this.pointers.set(e.pointerId, { type, ...p });
    e.preventDefault();

    if (type === 'pen') {
      if (this.mode !== 'idle') this.abandonGesture();
      this.penDown = true;
      if (this.opts.canMark()) this.beginMark(e.pointerId, p);
      else this.beginPan(e.pointerId, p);
      return;
    }

    if (type === 'touch') {
      const touches = this.touchIds();
      if (touches.length === 1) {
        if (this.opts.canMark() && this.opts.fingerMarking()) this.beginMark(e.pointerId, p);
        else this.beginPan(e.pointerId, p);
      } else if (touches.length === 2) {
        if (this.mode === 'mark') this.cancelMark();
        this.beginPinch();
      }
      return;
    }

    // mouse
    if (this.mode !== 'idle') return;
    if (
      e.button === 1 ||
      e.button === 2 ||
      (e.button === 0 && (this.spaceHeld || !this.opts.canMark()))
    ) {
      this.beginPan(e.pointerId, p);
      this.el.style.cursor = 'grabbing';
    } else if (e.button === 0) {
      if (e.shiftKey) {
        this.h.fill(p.x, p.y);
        this.owner = e.pointerId;
        this.mode = 'done';
      } else this.beginMark(e.pointerId, p, false);
    }
  }

  private move(e: PointerEvent) {
    const p = this.local(e);
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) {
      if (e.pointerType === 'mouse') this.h.hover(p);
      return;
    }
    const prev = { x: ptr.x, y: ptr.y };
    ptr.x = p.x;
    ptr.y = p.y;
    if (e.pointerType === 'mouse') this.h.hover(p);

    switch (this.mode) {
      case 'mark': {
        if (e.pointerId !== this.owner) return;
        if (Math.hypot(p.x - this.start.x, p.y - this.start.y) > LONG_PRESS_SLOP) {
          clearTimeout(this.longPressTimer);
        }
        // Use coalesced samples so fast pen strokes don't skip cells.
        const coalesced = e.getCoalescedEvents?.();
        for (const ce of coalesced && coalesced.length ? coalesced : [e]) {
          const q = this.local(ce);
          this.h.markMove(q.x, q.y);
        }
        break;
      }
      case 'pan':
        if (e.pointerId === this.owner) this.h.pan(p.x - prev.x, p.y - prev.y);
        break;
      case 'pinch':
        this.updatePinch();
        break;
    }
  }

  private up(e: PointerEvent, cancelled: boolean) {
    const had = this.pointers.delete(e.pointerId);
    if (e.pointerType === 'pen') this.penDown = false;
    if (!had) return;
    if (e.pointerType === 'mouse') this.el.style.cursor = this.spaceHeld ? 'grab' : '';

    if (this.mode === 'pinch') {
      const rest = this.touchIds();
      if (rest.length >= 2) this.beginPinch();
      else if (rest.length === 1) {
        const r = this.pointers.get(rest[0])!;
        this.beginPan(rest[0], r);
      } else this.mode = 'idle';
      return;
    }
    if (e.pointerId !== this.owner) return;
    clearTimeout(this.longPressTimer);
    if (this.mode === 'mark') {
      // A system-cancelled stroke keeps what was marked (autosaved, undoable).
      void cancelled;
      this.h.markEnd();
    }
    this.mode = 'idle';
    this.owner = -1;
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const p = this.local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const speed = e.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_ZOOM_SPEED; // ctrl+wheel = trackpad pinch
    this.h.zoom(Math.exp(-e.deltaY * unit * speed), p.x, p.y);
  }

  private beginMark(id: number, p: { x: number; y: number }, longPress = true) {
    this.mode = 'mark';
    this.owner = id;
    this.start = p;
    this.h.markStart(p.x, p.y);
    clearTimeout(this.longPressTimer);
    if (longPress) {
      this.longPressTimer = window.setTimeout(() => {
        if (this.mode !== 'mark' || this.owner !== id) return;
        this.h.markCancel();
        this.h.fill(this.start.x, this.start.y);
        this.mode = 'done';
      }, LONG_PRESS_MS);
    }
  }

  private cancelMark() {
    clearTimeout(this.longPressTimer);
    this.h.markCancel();
    this.mode = 'idle';
    this.owner = -1;
  }

  private beginPan(id: number, _p: { x: number; y: number }) {
    clearTimeout(this.longPressTimer);
    this.mode = 'pan';
    this.owner = id;
  }

  private beginPinch() {
    clearTimeout(this.longPressTimer);
    this.mode = 'pinch';
    this.owner = -1;
    const [a, b] = this.touchIds().map((id) => this.pointers.get(id)!);
    this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  private updatePinch() {
    const ids = this.touchIds();
    if (ids.length < 2) return;
    const [a, b] = ids.map((id) => this.pointers.get(id)!);
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    this.h.pan(cx - this.pinch.cx, cy - this.pinch.cy);
    if (this.pinch.d > 0 && d > 0) this.h.zoom(d / this.pinch.d, cx, cy);
    this.pinch = { d, cx, cy };
  }

  private abandonGesture() {
    if (this.mode === 'mark') this.cancelMark();
    this.mode = 'idle';
    this.owner = -1;
  }

  private touchIds() {
    return [...this.pointers].filter(([, p]) => p.type === 'touch').map(([id]) => id);
  }
}

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}
