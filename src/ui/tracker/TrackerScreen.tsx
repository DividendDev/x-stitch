import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { EMPTY, type ParkMarker, type Pattern } from '../../core/pattern/model';
import { floodRegion } from '../../core/progress/fill';
import { History } from '../../core/progress/history';
import { cellsOnLine } from '../../core/progress/line';
import { paginate } from '../../core/chart/layout';
import {
  normalizePdfOptions,
  pageGrid,
  pdfOptionsKey,
  type PdfOptions,
} from '../../core/chart/pdfLayout';
import { LineIndex, partialsByCell } from '../../core/chart/lineIndex';
import {
  decodeHistory,
  encodeHistory,
  mergeStitchChanges,
  nearestUndone,
  ProgressState,
  type Change,
  type StitchChange,
} from '../../core/progress/tracker';
import { recordActivity, type Session } from '../../core/stats/sessions';
import { getHistory, getPattern, getProgress, saveHistory, saveProgress } from '../../storage/repo';
import { navigate } from '../app/router';
import { useSetting } from '../app/settings';
import {
  PatternCanvas,
  type Cell,
  type MarkHandlers,
  type PatternCanvasHandle,
} from '../canvas/PatternCanvas';
import type { DisplayMode, RenderModel, RenderOptions } from '../canvas/renderer';
import { useTheme } from '../app/theme';
import { IconButton, Segmented, Toggle } from '../components/controls';
import { ExportSheet } from '../components/ExportSheet';
import { ShoppingListSheet } from '../threads/ShoppingListSheet';
import { Sheet } from '../components/Sheet';
import { useShortcuts } from '../input/keyboard';
import { StatsSheet } from './StatsSheet';
import { holdPattern, syncNow } from '../../storage/sync/sync';
import { ThreadDrawer } from './ThreadDrawer';

type Tool = 'stitch' | 'park' | 'lines';

/** How close (in cells) a tap must be to a backstitch or knot to mark it. */
const LINE_REACH = 0.42;

interface Loaded {
  pattern: Pattern;
  state: ProgressState;
  model: RenderModel;
  sessions: Session[];
  history: Change[];
}

export function TrackerScreen({ id }: { id: string }) {
  // While open, sync leaves this pattern alone; closing it lets remote changes in.
  useEffect(() => {
    const release = holdPattern(id);
    return () => {
      release();
      setTimeout(() => void syncNow(), 1000);
    };
  }, [id]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const pattern = await getPattern(id);
      if (!live) return;
      if (!pattern) return navigate({ name: 'library' }, true);
      // A draft isn't finished yet: it opens in the converter.
      if (pattern.draft) return navigate({ name: 'edit', id: pattern.id }, true);
      const [progress, saved] = await Promise.all([getProgress(pattern), getHistory(pattern.id)]);
      if (!live) return;
      const state = new ProgressState(
        pattern.cells,
        pattern.palette.length,
        progress.done,
        progress.parked,
        {
          partials: pattern.partials,
          backstitches: pattern.backstitches,
          knots: pattern.knots,
          partialsDone: progress.partialsDone,
          backDone: progress.backDone,
          knotsDone: progress.knotsDone,
        },
      );
      const model: RenderModel = {
        width: pattern.width,
        height: pattern.height,
        cells: pattern.cells,
        palette: pattern.palette,
        done: state.done,
        parked: state.parked,
        fabric: pattern.fabric?.rgb,
        partials: pattern.partials,
        backstitches: pattern.backstitches,
        knots: pattern.knots,
        partialsDone: state.partialsDone,
        backDone: state.backDone,
        knotsDone: state.knotsDone,
      };
      // Undo history from earlier visits, if it still fits this pattern.
      const history = saved ? decodeHistory(saved) : [];
      setLoaded({
        pattern,
        state,
        model,
        sessions: progress.sessions ?? [],
        history: history.every((c) => state.fits(c)) ? history : [],
      });
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (!loaded) return <div className="screen" />;
  return <Tracker {...loaded} />;
}

function Tracker({ pattern, state, model, sessions: initialSessions, history: saved }: Loaded) {
  const canvasRef = useRef<PatternCanvasHandle>(null);
  const history = useMemo(() => {
    const h = new History<Change>();
    h.restore(saved);
    return h;
  }, [saved]);
  const lines = useMemo(
    () => new LineIndex(pattern.backstitches, pattern.knots, pattern.width),
    [pattern],
  );
  const partsAt = useMemo(() => partialsByCell(pattern.partials, pattern.width), [pattern]);
  const theme = useTheme();
  const [rulers, setRulers] = useSetting('rulers', true);
  const [crosshair, setCrosshair] = useSetting('crosshair', true);
  const [showPages, setShowPages] = useSetting('showPages', false);
  const [symbolScale, setSymbolScale] = useSetting('symbolScale', 1);
  const [boldSymbols, setBoldSymbols] = useSetting('boldSymbols', false);
  const [themeSetting, setThemeSetting] = useSetting<'system' | 'light' | 'dark'>(
    'theme',
    'system',
  );
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [focus, setFocus] = useState<number | null>(null);
  const lastFocus = useRef<number | null>(null);
  const [tool, setTool] = useState<Tool>('stitch');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fingerMarking, setFingerMarking] = useSetting('fingerMarking', false);
  const [displayMode, setDisplayMode] = useSetting<DisplayMode>('displayMode', 'auto');
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [shopping, setShopping] = useState(false);
  const sessions = useRef(initialSessions);

  // --- autosave: every committed change is written; writes are coalesced. ---
  const saving = useRef<Promise<unknown> | null>(null);
  const dirty = useRef(false);
  const persist = useCallback(() => {
    dirty.current = true;
    if (saving.current) return;
    const run = (): Promise<unknown> => {
      dirty.current = false;
      return Promise.all([
        saveProgress({
          patternId: pattern.id,
          // Copies: the state's arrays are views into one shared buffer.
          done: state.done.slice(),
          doneCount: state.doneCount,
          parked: state.parked,
          partialsDone: state.partialsDone.slice(),
          backDone: state.backDone.slice(),
          knotsDone: state.knotsDone.slice(),
          sessions: sessions.current,
          updatedAt: Date.now(),
        }),
        saveHistory(pattern.id, encodeHistory(history.entries())),
      ])
        .catch((e) => console.error('autosave failed', e))
        .then(() => (dirty.current ? run() : (saving.current = null)));
    };
    saving.current = run();
  }, [pattern.id, state, history]);

  // Batch React updates for the progress readouts to one per frame.
  const frame = useRef(0);
  const refresh = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      rerender();
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /** Log net stitches for time and pace stats (undo counts as negative). */
  const record = useCallback((change: Change, backwards: boolean) => {
    if (change.kind !== 'stitch') return;
    let delta = 0;
    for (let k = 0; k < change.indices.length; k++) delta += change.after[k] - change.before[k];
    sessions.current = recordActivity(sessions.current, Date.now(), backwards ? -delta : delta);
  }, []);

  const commit = useCallback(
    (change: Change | null) => {
      if (!change) return;
      history.push(change);
      record(change, false);
      persist();
      refresh();
    },
    [history, record, persist, refresh],
  );

  const applyChange = useCallback(
    (change: Change, backwards: boolean) => {
      const touched = state.apply(change, backwards);
      record(change, backwards);
      if (change.kind === 'park') {
        model.parked = state.parked;
        canvasRef.current?.overlayChanged();
      } else canvasRef.current?.invalidate(touched);
      persist();
      refresh();
    },
    [state, model, record, persist, refresh],
  );

  const undo = useCallback(() => {
    const c = history.undo();
    if (c) applyChange(c, true);
  }, [history, applyChange]);
  const redo = useCallback(() => {
    const c = history.redo();
    if (c) applyChange(c, false);
  }, [history, applyChange]);

  // --- marking ---------------------------------------------------------------
  const W = pattern.width;
  const H = pattern.height;
  const inBounds = (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < W && c.y < H;
  const stroke = useRef<{ value: 0 | 1; last: Cell; changes: StitchChange[] } | null>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const toolRef = useRef(tool);
  toolRef.current = tool;

  const inFocus = (colour: number) =>
    colour !== EMPTY && (focusRef.current === null || focusRef.current === colour);
  /** Item indices to mark in cell i: its full stitch and part stitches, in focus. */
  const itemsIn = (i: number): number[] => {
    const out: number[] = [];
    if (inFocus(pattern.cells[i])) out.push(i);
    for (const k of partsAt.get(i) ?? [])
      if (inFocus(pattern.partials![k].palette)) out.push(state.partStart + k);
    return out;
  };
  const markable = (i: number) => itemsIn(i).length > 0;

  /** Backstitch/knot items near a point (cell units), respecting focus. */
  const linesAt = (c: Cell): number[] =>
    lines
      .hit(c.fx ?? c.x + 0.5, c.fy ?? c.y + 0.5, LINE_REACH)
      .filter((h) =>
        inFocus(
          h.kind === 'back'
            ? pattern.backstitches![h.index].palette
            : pattern.knots![h.index].palette,
        ),
      )
      .map((h) => (h.kind === 'back' ? state.backStart : state.knotStart) + h.index);

  const markItems = (idx: number[]) => {
    const s = stroke.current!;
    const ch = state.setCells(idx, s.value);
    if (ch) {
      s.changes.push(ch);
      canvasRef.current?.invalidate(ch.indices);
      refresh();
    }
  };

  const markCells = (cells: Cell[]) => {
    const s = stroke.current!;
    if (toolRef.current === 'lines') {
      // Sample along the drag so fast strokes don't skip lines.
      const idx = new Set<number>();
      for (const c of cells) for (const i of linesAt(c)) idx.add(i);
      return markItems([...idx]);
    }
    const idx = cells.filter(inBounds).flatMap((c) => itemsIn(c.y * W + c.x));
    const ch = state.setCells(idx, s.value);
    if (ch) {
      s.changes.push(ch);
      canvasRef.current?.invalidate(ch.indices);
      refresh();
    }
  };

  const toggleParked = (c: Cell) => {
    if (!inBounds(c)) return;
    const i = c.y * W + c.x;
    const colour = pattern.cells[i];
    if (colour === EMPTY) return;
    const existing = state.parked.findIndex((p) => p.x === c.x && p.y === c.y);
    const next: ParkMarker[] =
      existing >= 0
        ? state.parked.filter((_, k) => k !== existing)
        : [...state.parked, { x: c.x, y: c.y, paletteIndex: colour }];
    commit(state.setParked(next));
    model.parked = state.parked;
    canvasRef.current?.overlayChanged();
  };

  const marking: MarkHandlers = {
    start(c) {
      if (toolRef.current === 'park') return toggleParked(c);
      if (toolRef.current === 'lines') {
        const hit = linesAt(c);
        stroke.current = {
          value: hit.length && state.items[hit[0]] ? 0 : 1,
          last: c,
          changes: [],
        };
        if (hit.length) markItems([hit[0]]);
        return;
      }
      if (!inBounds(c)) {
        stroke.current = null;
        return;
      }
      const i = c.y * W + c.x;
      if (!markable(i)) {
        // Starting on a dimmed or empty cell: still allow dragging onto focus cells (marking).
        stroke.current = { value: 1, last: c, changes: [] };
        return;
      }
      stroke.current = { value: state.items[itemsIn(i)[0]] ? 0 : 1, last: c, changes: [] };
      markCells([c]);
    },
    move(c) {
      const s = stroke.current;
      if (!s) return;
      if (toolRef.current === 'lines') {
        // Interpolate exact positions every ~1/4 cell between samples.
        const ax = s.last.fx ?? s.last.x + 0.5;
        const ay = s.last.fy ?? s.last.y + 0.5;
        const bx = c.fx ?? c.x + 0.5;
        const by = c.fy ?? c.y + 0.5;
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 4));
        const pts: Cell[] = [];
        for (let k = 1; k <= n; k++) {
          const fx = ax + ((bx - ax) * k) / n;
          const fy = ay + ((by - ay) * k) / n;
          pts.push({ x: Math.floor(fx), y: Math.floor(fy), fx, fy });
        }
        s.last = c;
        return markCells(pts);
      }
      if (c.x === s.last.x && c.y === s.last.y) return;
      const line = cellsOnLine(s.last.x, s.last.y, c.x, c.y).map(([x, y]) => ({ x, y }));
      s.last = c;
      markCells(line.slice(1));
    },
    end() {
      const s = stroke.current;
      stroke.current = null;
      if (s) commit(mergeStitchChanges(s.changes));
    },
    cancel() {
      const s = stroke.current;
      stroke.current = null;
      if (!s) return;
      for (let k = s.changes.length - 1; k >= 0; k--) {
        canvasRef.current?.invalidate(state.apply(s.changes[k], true));
      }
      refresh();
    },
    fill(c) {
      if (toolRef.current !== 'stitch' || !inBounds(c)) return;
      const i = c.y * W + c.x;
      if (!markable(i)) return;
      const region = floodRegion(pattern.cells, W, H, c.x, c.y);
      const ch = state.setCells(region, state.done[i] ? 0 : 1);
      if (ch) canvasRef.current?.invalidate(ch.indices);
      commit(ch);
    },
  };

  // Flush on leaving / backgrounding (iPad may kill a backgrounded PWA).
  useEffect(() => {
    const flush = () => dirty.current && persist();
    const onVis = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
    };
  }, [persist]);

  const setFocusColour = (i: number | null) => {
    if (i !== null) lastFocus.current = i;
    setFocus(i);
  };
  const toggleFocus = () => {
    if (focus !== null) return setFocusColour(null);
    const h = canvasRef.current?.hoveredCell();
    const under =
      h && h.x >= 0 && h.y >= 0 && h.x < W && h.y < H ? pattern.cells[h.y * W + h.x] : EMPTY;
    if (under !== EMPTY) return setFocusColour(under);
    if (lastFocus.current !== null) return setFocusColour(lastFocus.current);
    const firstOpen = pattern.palette.findIndex(
      (_, k) => state.doneByColour[k] < state.totalByColour[k],
    );
    setFocusColour(firstOpen >= 0 ? firstOpen : 0);
  };

  /** Jump to the unstitched cell of the focus colour nearest the view centre. */
  const goToNext = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const v = canvas.view();
    const el = document.querySelector('.tracker .pattern-canvas');
    const r = el?.getBoundingClientRect();
    const cx = ((r?.width ?? 0) / 2 - v.x) / v.scale;
    const cy = ((r?.height ?? 0) / 2 - v.y) / v.scale;
    const i = nearestUndone(state, W, focus, cx, cy, pattern.palette.length);
    if (i < 0) return;
    canvas.showCell(i % W, Math.floor(i / W));
  };

  useShortcuts({
    n: goToNext,
    l: () => setTool((t) => (t === 'lines' ? 'stitch' : 'lines')),
    'mod+z': undo,
    'mod+shift+z': redo,
    'mod+y': redo,
    f: toggleFocus,
    Escape: () => setFocusColour(null),
    '+': () => canvasRef.current?.zoomBy(1.25),
    '=': () => canvasRef.current?.zoomBy(1.25),
    '-': () => canvasRef.current?.zoomBy(0.8),
    '0': () => canvasRef.current?.fit(),
    p: () => setTool((t) => (t === 'park' ? 'stitch' : 'park')),
  });

  // Page outlines follow this pattern's saved PDF paper and square size.
  const [pdfStored] = useSetting<Partial<PdfOptions> | null>(pdfOptionsKey(pattern.id), null);
  const { paper: pdfPaper, cellMm: pdfCell } = normalizePdfOptions(pdfStored);
  const pages = useMemo(() => {
    if (!showPages) return null;
    const g = pageGrid({ paper: pdfPaper, cellMm: pdfCell });
    return paginate(W, H, g.perX, g.perY, g.overlap).pages;
  }, [showPages, W, H, pdfPaper, pdfCell]);
  const options = useMemo<RenderOptions>(
    () => ({
      mode: displayMode,
      focus,
      theme,
      rulers,
      crosshair,
      pages,
      symbolScale,
      boldSymbols,
    }),
    [displayMode, focus, theme, rulers, crosshair, pages, symbolScale, boldSymbols],
  );
  const hasLines = lines.backstitches.length + lines.knots.length > 0;
  const pct = state.percent();

  return (
    <div className="screen tracker">
      <header className="topbar">
        <IconButton icon="back" label="Library" onClick={() => navigate({ name: 'library' })} />
        <h1>{pattern.title}</h1>
        <button
          type="button"
          className="progress-pill"
          title={`${state.doneCount} / ${state.totalCount}`}
          aria-label="Stats"
          onClick={() => setStatsOpen(true)}
        >
          {pct > 0 && pct < 0.1 ? '<0.1' : pct.toFixed(1)}%
        </button>
        <div className="spacer" />
        <IconButton icon="undo" label="Undo (Ctrl+Z)" onClick={undo} disabled={!history.canUndo} />
        <IconButton icon="redo" label="Redo (Ctrl+Y)" onClick={redo} disabled={!history.canRedo} />
        {hasLines && (
          <IconButton
            icon="line"
            label="Backstitch & knots (L)"
            active={tool === 'lines'}
            onClick={() => setTool(tool === 'lines' ? 'stitch' : 'lines')}
          />
        )}
        <IconButton icon="next" label="Next unstitched (N)" onClick={goToNext} />
        <IconButton
          icon="flag"
          label="Parking markers (P)"
          active={tool === 'park'}
          onClick={() => setTool(tool === 'park' ? 'stitch' : 'park')}
        />
        <IconButton
          icon="focus"
          label="Focus colour (F)"
          active={focus !== null}
          onClick={toggleFocus}
        />
        <IconButton icon="fit" label="Fit (0)" onClick={() => canvasRef.current?.fit()} />
        <IconButton icon="printer" label="Export PDF" onClick={() => setExporting(true)} />
        <IconButton icon="sliders" label="Settings" onClick={() => setSettingsOpen(true)} />
      </header>
      <div className="progress-track">
        <span style={{ width: `${pct}%` }} />
      </div>

      <div className={`tracker-body ${drawerOpen ? '' : 'drawer-closed'}`}>
        <PatternCanvas
          ref={canvasRef}
          model={model}
          options={options}
          marking={marking}
          fingerMarking={fingerMarking}
          className={tool === 'park' ? 'tool-park' : tool === 'lines' ? 'tool-lines' : ''}
        />
        <aside className="drawer">
          <button
            type="button"
            className="drawer-handle"
            aria-label={drawerOpen ? 'Hide threads' : 'Show threads'}
            onClick={() => setDrawerOpen(!drawerOpen)}
          >
            <span />
          </button>
          <ThreadDrawer
            palette={pattern.palette}
            state={state}
            focus={focus}
            onFocus={setFocusColour}
          />
        </aside>
      </div>

      {exporting && <ExportSheet pattern={pattern} onClose={() => setExporting(false)} />}

      {statsOpen && (
        <StatsSheet
          pattern={pattern}
          state={state}
          sessions={sessions.current}
          onClose={() => setStatsOpen(false)}
          onShoppingList={() => {
            setStatsOpen(false);
            setShopping(true);
          }}
        />
      )}
      {shopping && <ShoppingListSheet pattern={pattern} onClose={() => setShopping(false)} />}

      {settingsOpen && (
        <Sheet title="Settings" onClose={() => setSettingsOpen(false)}>
          <div className="field row">
            <span className="field-label">Finger marks stitches</span>
            <Toggle
              label="Finger marks stitches"
              checked={fingerMarking}
              onChange={setFingerMarking}
            />
          </div>
          <div className="field row">
            <span className="field-label">Rulers</span>
            <Toggle label="Rulers" checked={rulers} onChange={setRulers} />
          </div>
          <div className="field row">
            <span className="field-label">Highlight row and column</span>
            <Toggle label="Highlight row and column" checked={crosshair} onChange={setCrosshair} />
          </div>
          <div className="field row">
            <span className="field-label">Show printed pages</span>
            <Toggle label="Show printed pages" checked={showPages} onChange={setShowPages} />
          </div>
          <div className="field">
            <span className="field-label">Symbol size</span>
            <Segmented<number>
              label="Symbol size"
              value={symbolScale}
              onChange={setSymbolScale}
              options={[
                { value: 0.8, label: 'Small' },
                { value: 1, label: 'Medium' },
                { value: 1.25, label: 'Large' },
              ]}
            />
          </div>
          <div className="field row">
            <span className="field-label">Bold symbols</span>
            <Toggle label="Bold symbols" checked={boldSymbols} onChange={setBoldSymbols} />
          </div>
          <div className="field">
            <span className="field-label">Appearance</span>
            <Segmented<'system' | 'light' | 'dark'>
              label="Appearance"
              value={themeSetting}
              onChange={setThemeSetting}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
          <div className="field">
            <span className="field-label">Display</span>
            <Segmented<DisplayMode>
              label="Display"
              value={displayMode}
              onChange={setDisplayMode}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'colour', label: 'Colour' },
                { value: 'symbol', label: 'Symbols' },
              ]}
            />
          </div>
        </Sheet>
      )}
    </div>
  );
}
