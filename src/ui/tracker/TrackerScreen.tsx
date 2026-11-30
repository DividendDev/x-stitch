import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { EMPTY, type ParkMarker, type Pattern } from '../../core/pattern/model';
import { floodRegion } from '../../core/progress/fill';
import { History } from '../../core/progress/history';
import { cellsOnLine } from '../../core/progress/line';
import {
  mergeStitchChanges,
  ProgressState,
  type Change,
  type StitchChange,
} from '../../core/progress/tracker';
import { recordActivity, type Session } from '../../core/stats/sessions';
import { getPattern, getProgress, saveProgress } from '../../storage/repo';
import { exportPdf } from '../app/exportPdf';
import { navigate } from '../app/router';
import { useSetting } from '../app/settings';
import {
  PatternCanvas,
  type Cell,
  type MarkHandlers,
  type PatternCanvasHandle,
} from '../canvas/PatternCanvas';
import type { DisplayMode, RenderModel, RenderOptions } from '../canvas/renderer';
import { IconButton, Segmented, Toggle } from '../components/controls';
import { Sheet } from '../components/Sheet';
import { useShortcuts } from '../input/keyboard';
import { StatsSheet } from './StatsSheet';
import { ThreadDrawer } from './ThreadDrawer';

type Tool = 'stitch' | 'park';

interface Loaded {
  pattern: Pattern;
  state: ProgressState;
  model: RenderModel;
  sessions: Session[];
}

export function TrackerScreen({ id }: { id: string }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const pattern = await getPattern(id);
      if (!live) return;
      if (!pattern) return navigate({ name: 'library' }, true);
      const progress = await getProgress(pattern);
      if (!live) return;
      const state = new ProgressState(
        pattern.cells,
        pattern.palette.length,
        progress.done,
        progress.parked,
      );
      const model: RenderModel = {
        width: pattern.width,
        height: pattern.height,
        cells: pattern.cells,
        palette: pattern.palette,
        done: state.done,
        parked: state.parked,
        fabric: pattern.fabric?.rgb,
      };
      setLoaded({ pattern, state, model, sessions: progress.sessions ?? [] });
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (!loaded) return <div className="screen" />;
  return <Tracker {...loaded} />;
}

function Tracker({ pattern, state, model, sessions: initialSessions }: Loaded) {
  const canvasRef = useRef<PatternCanvasHandle>(null);
  const history = useRef(new History<Change>()).current;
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
  const sessions = useRef(initialSessions);

  // --- autosave: every committed change is written; writes are coalesced. ---
  const saving = useRef<Promise<unknown> | null>(null);
  const dirty = useRef(false);
  const persist = useCallback(() => {
    dirty.current = true;
    if (saving.current) return;
    const run = (): Promise<unknown> => {
      dirty.current = false;
      return saveProgress({
        patternId: pattern.id,
        done: state.done,
        doneCount: state.doneCount,
        parked: state.parked,
        sessions: sessions.current,
        updatedAt: Date.now(),
      })
        .catch((e) => console.error('autosave failed', e))
        .then(() => (dirty.current ? run() : (saving.current = null)));
    };
    saving.current = run();
  }, [pattern.id, state]);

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

  const markable = (i: number) => {
    const c = pattern.cells[i];
    return c !== EMPTY && (focusRef.current === null || focusRef.current === c);
  };

  const markCells = (cells: Cell[]) => {
    const s = stroke.current!;
    const idx = cells
      .filter(inBounds)
      .map((c) => c.y * W + c.x)
      .filter(markable);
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
      stroke.current = { value: state.done[i] ? 0 : 1, last: c, changes: [] };
      markCells([c]);
    },
    move(c) {
      const s = stroke.current;
      if (!s || (c.x === s.last.x && c.y === s.last.y)) return;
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
      if (toolRef.current === 'park' || !inBounds(c)) return;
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

  useShortcuts({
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

  const options = useMemo<RenderOptions>(
    () => ({ mode: displayMode, focus }),
    [displayMode, focus],
  );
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
        <IconButton
          icon="printer"
          label="Export PDF"
          disabled={exporting}
          onClick={async () => {
            setExporting(true);
            try {
              await exportPdf(pattern);
            } finally {
              setExporting(false);
            }
          }}
        />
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
          className={tool === 'park' ? 'tool-park' : ''}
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

      {statsOpen && (
        <StatsSheet
          pattern={pattern}
          state={state}
          sessions={sessions.current}
          onClose={() => setStatsOpen(false)}
        />
      )}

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
