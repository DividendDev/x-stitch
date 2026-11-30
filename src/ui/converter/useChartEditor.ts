import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import {
  applyOverrides,
  emptyOverrides,
  paletteKey,
  type Chart,
  type Overrides,
} from '../../core/pattern/edits';
import { EMPTY } from '../../core/pattern/model';
import { nextSymbol } from '../../core/pattern/symbols';
import { floodRegion } from '../../core/progress/fill';
import { History } from '../../core/progress/history';
import { cellsOnLine } from '../../core/progress/line';
import type { Cell, MarkHandlers, PatternCanvasHandle } from '../canvas/PatternCanvas';

export type EditTool = 'pan' | 'pencil' | 'eyedropper' | 'eraser' | 'fill';

/** One undoable step: [cell, override before, override after] (undefined = none). */
type Step = [number, string | null | undefined, string | null | undefined][];

/** Serialisable form of Overrides for `source.settings`. */
export interface SavedOverrides {
  width: number;
  height: number;
  cells: [number, string | null][];
  entries: [string, Overrides['entries'] extends Map<string, infer E> ? E : never][];
}

export function saveOverrides(o: Overrides): SavedOverrides | undefined {
  if (!o.cells.size) return undefined;
  return { width: o.width, height: o.height, cells: [...o.cells], entries: [...o.entries] };
}

/**
 * Hand edits on the converter preview. Strokes paint straight into the shown
 * chart for speed and are committed to the override layer when they end.
 */
export function useChartEditor<T extends Chart>(
  base: T | null,
  canvas: RefObject<PatternCanvasHandle | null>,
  selected: number | null,
  setSelected: (i: number | null) => void,
) {
  const [tool, setTool] = useState<EditTool>('pan');
  const [overrides, setOverrides] = useState<Overrides>(() => emptyOverrides(0, 0));
  const [, setVersion] = useState(0);
  const history = useRef(new History<Step>());

  const sized = !!base && overrides.width === base.width && overrides.height === base.height;
  /** Overrides exist but were made at another chart size, so they're hidden. */
  const hiddenEdits = !!base && overrides.cells.size > 0 && !sized;

  const chart = useMemo(() => {
    if (!base) return null;
    const out = applyOverrides(base, overrides, nextSymbol);
    // Strokes write into the shown cells; never let them touch the base chart.
    return out === base ? { ...out, cells: out.cells.slice() } : out;
  }, [base, overrides]);

  const live = useRef({ chart, tool, selected, overrides, sized });
  live.current = { chart, tool, selected, overrides, sized };
  const stroke = useRef<{ changed: Map<number, number>; last: Cell | null } | null>(null);

  const paint = (indices: Iterable<number>, value: number) => {
    const s = stroke.current;
    const c = live.current.chart;
    if (!s || !c) return;
    const touched: number[] = [];
    for (const i of indices) {
      if (c.cells[i] === value) continue;
      if (!s.changed.has(i)) s.changed.set(i, c.cells[i]);
      c.cells[i] = value;
      touched.push(i);
    }
    if (touched.length) canvas.current?.invalidate(touched);
  };

  const paintValue = () => {
    const { tool, selected, chart } = live.current;
    if (tool === 'eraser') return EMPTY;
    if (selected === null || !chart || selected >= chart.palette.length) return null;
    return selected;
  };

  const inside = (p: Cell) => {
    const c = live.current.chart!;
    return p.x >= 0 && p.y >= 0 && p.x < c.width && p.y < c.height;
  };

  const commit = useCallback(() => {
    const s = stroke.current;
    stroke.current = null;
    const c = live.current.chart;
    if (!s || !c || !s.changed.size) return;
    const prev = live.current.sized ? live.current.overrides : emptyOverrides(c.width, c.height);
    const next: Overrides = {
      width: c.width,
      height: c.height,
      cells: new Map(prev.cells),
      entries: new Map(prev.entries),
    };
    const step: Step = [];
    for (const i of s.changed.keys()) {
      const v = c.cells[i];
      let key: string | null = null;
      if (v !== EMPTY) {
        const p = c.palette[v];
        key = paletteKey(p);
        next.entries.set(key, { thread: p.thread, name: p.name, rgb: p.rgb, blend: p.blend });
      }
      step.push([i, prev.cells.get(i), key]);
      next.cells.set(i, key);
    }
    history.current.push(step);
    setOverrides(next);
  }, []);

  const cancel = useCallback(() => {
    const s = stroke.current;
    stroke.current = null;
    const c = live.current.chart;
    if (!s || !c) return;
    for (const [i, v] of s.changed) c.cells[i] = v;
    canvas.current?.invalidate([...s.changed.keys()]);
  }, [canvas]);

  const fillAt = (p: Cell) => {
    const c = live.current.chart!;
    const v = paintValue();
    if (v === null || !inside(p)) return;
    stroke.current = { changed: new Map(), last: null };
    paint(floodRegion(c.cells, c.width, c.height, p.x, p.y, true), v);
    commit();
  };

  const handlers: MarkHandlers | null = useMemo(() => {
    if (tool === 'pan') return null;
    return {
      start(p) {
        const { chart, tool } = live.current;
        if (!chart || !inside(p)) return;
        if (tool === 'eyedropper') {
          const v = chart.cells[p.y * chart.width + p.x];
          if (v !== EMPTY) {
            setSelected(v);
            setTool('pencil');
          }
          return;
        }
        if (tool === 'fill') return fillAt(p);
        const v = paintValue();
        if (v === null) return;
        stroke.current = { changed: new Map(), last: p };
        paint([p.y * chart.width + p.x], v);
      },
      move(p) {
        const s = stroke.current;
        const c = live.current.chart;
        const v = paintValue();
        if (!s || !c || v === null) return;
        const from = s.last ?? p;
        const idx: number[] = [];
        for (const [x, y] of cellsOnLine(from.x, from.y, p.x, p.y))
          if (x >= 0 && y >= 0 && x < c.width && y < c.height) idx.push(y * c.width + x);
        s.last = p;
        paint(idx, v);
      },
      end: commit,
      cancel,
      fill: fillAt,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, commit, cancel]);

  const applyStep = (step: Step, undo: boolean) => {
    const c = live.current.chart;
    if (!c || !live.current.sized) return;
    const prev = live.current.overrides;
    const next: Overrides = { ...prev, cells: new Map(prev.cells) };
    for (const [i, before, after] of step) {
      const v = undo ? before : after;
      if (v === undefined) next.cells.delete(i);
      else next.cells.set(i, v);
    }
    setOverrides(next);
  };

  return {
    chart,
    tool,
    setTool,
    handlers,
    overrides,
    hiddenEdits,
    editCount: overrides.cells.size,
    canUndo: history.current.canUndo,
    canRedo: history.current.canRedo,
    undo() {
      const s = history.current.undo();
      if (s) applyStep(s, true);
      setVersion((v) => v + 1);
    },
    redo() {
      const s = history.current.redo();
      if (s) applyStep(s, false);
      setVersion((v) => v + 1);
    },
    clear() {
      history.current.clear();
      setOverrides(emptyOverrides(0, 0));
    },
    /** Bring back hand edits saved with a pattern. */
    restore(saved: SavedOverrides | undefined) {
      history.current.clear();
      setOverrides(
        saved
          ? {
              width: saved.width,
              height: saved.height,
              cells: new Map(saved.cells),
              entries: new Map(saved.entries),
            }
          : emptyOverrides(0, 0),
      );
    },
  };
}
