import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NO_ADJUST, type Adjust } from '../../core/image/adjust';
import {
  applyEdits,
  dominantBorderColour,
  editRef,
  paletteKey,
  type ColourEdit,
} from '../../core/pattern/edits';
import {
  DEFAULT_FABRIC,
  FABRIC_COUNTS,
  threadKey,
  type Fabric,
  type Pattern,
} from '../../core/pattern/model';
import type { Viewport } from '../../core/view/viewport';
import { countByColour, finishedSizeCm } from '../../core/pattern/stats';
import { DEFAULT_SETTINGS, heightForWidth, type ConvertResult } from '../../core/pipeline';
import { savePattern, newId } from '../../storage/repo';
import { CancelledError, ConvertClient } from '../../workers/convertClient';
import { navigate } from '../app/router';
import { useSetting } from '../app/settings';
import { useStash } from '../app/stash';
import { useThreadLibrary } from '../app/threads';
import { PatternCanvas, type PatternCanvasHandle } from '../canvas/PatternCanvas';
import type { RenderOptions } from '../canvas/renderer';
import { Field, IconButton, Segmented, Slider, Toggle } from '../components/controls';
import { Icon, type IconName } from '../components/Icon';
import { AdjustPanel } from './AdjustPanel';
import { CompareOverlay, type CompareOverlayHandle } from './CompareOverlay';
import { Cropper } from './Cropper';
import { FabricPicker } from './FabricPicker';
import {
  chartThumbnail,
  cropPixels,
  cropRaster,
  FULL_CROP,
  loadImageFile,
  type Crop,
  type SourceImage,
} from './image';
import { KeyPanel } from './KeyPanel';
import { EstimateCard } from './EstimateCard';
import { InfoTip } from '../components/InfoTip';
import { QualityCard, type QualityHighlight } from '../components/QualityCard';
import { checkQuality, colourMask, loneStitchMask } from '../../core/pattern/quality';
import { SYMBOLS } from '../../core/pattern/symbols';
import { ThreadPicker } from './ThreadPicker';
import { saveOverrides, useChartEditor, type EditTool } from './useChartEditor';

const TOOLS: { tool: EditTool; icon: IconName; label: string; key: string }[] = [
  { tool: 'pan', icon: 'hand', label: 'Move', key: 'v' },
  { tool: 'pencil', icon: 'pen', label: 'Pencil', key: 'b' },
  { tool: 'eyedropper', icon: 'picker', label: 'Pick colour', key: 'i' },
  { tool: 'eraser', icon: 'eraser', label: 'Eraser (unstitch)', key: 'e' },
  { tool: 'fill', icon: 'bucket', label: 'Fill', key: 'g' },
];

type View = 'crop' | 'colour' | 'symbol';
const MAX_SIDE = 400;
/** Choices for the top of the colour slider. */
const COLOUR_LIMITS = [60, 120, 200] as const;

export function ConverterScreen() {
  const [source, setSource] = useState<SourceImage | null>(null);
  const [crop, setCrop] = useState<Crop>(FULL_CROP);
  const [width, setWidth] = useState(120);
  const [fabric, setFabric] = useState<number>(14);
  const [maxColours, setMaxColours] = useState(DEFAULT_SETTINGS.maxColours);
  const [dither, setDither] = useState(DEFAULT_SETTINGS.dither);
  const [confetti, setConfetti] = useState(DEFAULT_SETTINGS.confetti);
  const [adjust, setAdjust] = useState<Adjust>(NO_ADJUST);
  const [blends, setBlends] = useState(false);
  const [fabricColour, setFabricColour] = useState<Fabric>(DEFAULT_FABRIC);
  const [compare, setCompare] = useState(false);
  const [edits, setEdits] = useState<ColourEdit[]>([]);
  const [view, setView] = useState<View>('colour');
  const [result, setResult] = useState<ConvertResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [merging, setMerging] = useState(false);
  const [picking, setPicking] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [brands, setBrands] = useSetting<string[]>('convertBrands', ['DMC']);
  const lib = useThreadLibrary();
  const convertibleBrands = lib.brands().filter((b) => !b.derivedFrom);
  const activeBrands = brands.filter((b) => convertibleBrands.some((c) => c.id === b));
  const brandKey = activeBrands.join('|');
  const stash = useStash();
  const [ownedOnly, setOwnedOnly] = useSetting('convertOwnedOnly', false);
  const [colourLimit, setColourLimit] = useSetting<number>('colourLimit', COLOUR_LIMITS[0]);
  const chooseColourLimit = (limit: number) => {
    setColourLimit(limit);
    if (maxColours > limit) setMaxColours(limit);
  };
  // Owned threads in the chosen brands; "Only threads I own" needs at least two.
  const ownedKey = useMemo(() => {
    const ids = brandKey ? brandKey.split('|') : ['DMC'];
    return lib
      .threads(ids)
      .filter((t) => (stash.get(threadKey(t)) ?? 0) > 0)
      .map(threadKey)
      .join('|');
  }, [lib, brandKey, stash]);
  const ownedCount = ownedKey ? ownedKey.split('|').length : 0;
  const useOwned = ownedOnly && ownedCount >= 2;
  const threadList = useMemo(() => {
    const ids = brandKey ? brandKey.split('|') : ['DMC'];
    const owned = useOwned ? new Set(ownedKey.split('|')) : null;
    if (!owned && ids.length === 1 && ids[0] === 'DMC') return undefined;
    return lib
      .threads(ids)
      .filter((t) => !owned || owned.has(threadKey(t)))
      .map((t) => ({
        brand: t.brand,
        code: t.code,
        name: t.name,
        rgb: [...t.rgb] as [number, number, number],
      }));
  }, [lib, brandKey, useOwned, ownedKey]);
  const clientRef = useRef<ConvertClient | null>(null);
  const canvasRef = useRef<PatternCanvasHandle>(null);
  const compareRef = useRef<CompareOverlayHandle>(null);
  const viewRef = useRef<Viewport | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    clientRef.current = new ConvertClient();
    return () => clientRef.current?.dispose();
  }, []);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.url);
    },
    [source],
  );

  const cropPx = source ? cropPixels(source, crop) : null;
  const maxWidth = cropPx
    ? Math.max(10, Math.min(MAX_SIDE, Math.floor((MAX_SIDE * cropPx.w) / cropPx.h)))
    : MAX_SIDE;
  const w = Math.min(width, maxWidth);
  const h = cropPx ? Math.min(MAX_SIDE, heightForWidth(w, cropPx.w, cropPx.h)) : 0;

  // Re-run the pipeline (debounced; latest wins) whenever inputs change.
  useEffect(() => {
    if (!source) return;
    const t = setTimeout(() => {
      setBusy(true);
      setError(null);
      clientRef
        .current!.convert(
          cropRaster(source, crop),
          {
            width: w,
            height: h,
            maxColours,
            dither,
            confetti,
            seed: 1,
            blends,
            adjust,
          },
          threadList,
        )
        .then((r) => {
          setResult(r);
          setBusy(false);
        })
        .catch((e) => {
          if (e instanceof CancelledError) return;
          setBusy(false);
          setError(String(e.message ?? e));
        });
    }, 140);
    return () => clearTimeout(t);
  }, [source, crop, w, h, maxColours, dither, confetti, threadList, blends, adjust]);

  const edited = useMemo(() => (result ? applyEdits(result, edits) : null), [result, edits]);
  const editor = useChartEditor(edited, canvasRef, selected, setSelected);
  const chart = editor.chart;
  const quality = useMemo(
    () =>
      chart
        ? checkQuality({
            ...chart,
            source: cropPx ? { width: cropPx.w, height: cropPx.h } : undefined,
          })
        : null,
    // cropPx is rebuilt each render; its size is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chart, cropPx?.w, cropPx?.h],
  );
  const estimateInput = useMemo(
    () => (chart ? { ...chart, fabricCount: fabric } : null),
    [chart, fabric],
  );
  const model = useMemo(
    () => (chart ? { ...chart, fabric: fabricColour.rgb } : null),
    [chart, fabricColour],
  );
  const unstitched = edits.filter((e) => e.kind === 'unstitch');
  // The background is judged on the conversion itself, not the edited chart: once it is
  // unstitched the next edge colour must not take its place.
  const background = useMemo(() => {
    const i = result ? dominantBorderColour(result) : null;
    return i === null ? null : result!.palette[i];
  }, [result]);
  const unstitchKey = (e: (typeof unstitched)[number]) =>
    `${threadKey(e.from)}${e.fromBlend ? '+' + threadKey(e.fromBlend) : ''}`;
  const backgroundEdit = background
    ? unstitched.find((e) => unstitchKey(e) === paletteKey(background))
    : undefined;

  // The original photo, cropped, for the before/after split.
  const [cropUrl, setCropUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!compare || !source) return;
    const r = cropPixels(source, crop);
    const c = document.createElement('canvas');
    c.width = r.w;
    c.height = r.h;
    c.getContext('2d')!.drawImage(source.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    let url = '';
    let live = true;
    c.toBlob((b) => {
      if (!b || !live) return;
      url = URL.createObjectURL(b);
      setCropUrl(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
      setCropUrl(null);
    };
  }, [compare, source, crop]);

  // Keyboard: tool shortcuts and undo while editing.
  useEffect(() => {
    if (view === 'crop') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) editor.redo();
        else editor.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        editor.redo();
        return;
      }
      if (mod || e.altKey) return;
      const t = TOOLS.find((t) => t.key === e.key.toLowerCase());
      if (t) editor.setTool(t.tool);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, editor]);
  const counts = useMemo(
    () => (chart ? countByColour(chart.cells, chart.palette.length) : []),
    [chart],
  );
  // A stitchability problem picked out on the chart.
  const [issueShown, setIssueShown] = useState<QualityHighlight | null>(null);
  const highlight = useMemo(() => {
    if (!chart || !issueShown || !quality) return null;
    if (issueShown.id === 'confetti') return loneStitchMask(chart.cells, chart.width, chart.height);
    if (issueShown.id === 'rare') return colourMask(chart.cells, quality.rare);
    const pairs =
      issueShown.pair === undefined ? quality.similar : [quality.similar[issueShown.pair]];
    return colourMask(
      chart.cells,
      pairs.filter(Boolean).flatMap((s) => [s.a, s.b]),
    );
  }, [chart, issueShown, quality]);
  // Picking a thread takes over from a shown problem.
  useEffect(() => {
    if (selected !== null) setIssueShown(null);
  }, [selected]);
  // A problem that has gone (fixed, or settings changed) stops being shown.
  useEffect(() => {
    if (!issueShown || !quality) return;
    const still =
      issueShown.id === 'similar'
        ? issueShown.pair === undefined
          ? quality.similar.length > 0
          : issueShown.pair < quality.similar.length
        : quality.issues.some((i) => i.id === issueShown.id);
    if (!still) setIssueShown(null);
  }, [issueShown, quality]);
  const renderOptions = useMemo<RenderOptions>(
    // Painting with a thread shouldn't fade the rest of the chart.
    () => ({
      mode: view === 'symbol' ? 'symbol' : 'colour',
      focus: editor.tool === 'pan' && !highlight ? selected : null,
      highlight,
    }),
    [view, selected, editor.tool, highlight],
  );

  const pickFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const src = await loadImageFile(file);
      setSource(src);
      setCrop(FULL_CROP);
      setEdits([]);
      editor.clear();
      setSelected(null);
      setResult(null);
      setTitle((t) => t || src.name);
      setView('crop');
    } catch {
      setError('Could not read that image');
    }
  };

  const onSelect = (i: number) => {
    if (!chart) return;
    if (merging && selected !== null && selected !== i) {
      const from = editRef(chart.palette[selected]);
      const into = editRef(chart.palette[i]);
      setEdits((e) => [
        ...e,
        { kind: 'merge', ...from, into: into.from, intoBlend: into.fromBlend },
      ]);
      setMerging(false);
      setSelected(null);
      return;
    }
    setMerging(false);
    setSelected(selected === i ? null : i);
  };

  const save = useCallback(async () => {
    if (!chart || !source || saving) return;
    setSaving(true);
    const now = Date.now();
    const pattern: Pattern = {
      id: newId(),
      title: title.trim() || source.name || 'Untitled',
      width: chart.width,
      height: chart.height,
      fabricCount: fabric,
      fabric: fabricColour,
      palette: chart.palette,
      cells: chart.cells,
      source: {
        kind: 'image',
        name: source.name,
        settings: {
          crop,
          width: w,
          maxColours,
          dither,
          confetti,
          edits,
          brands: activeBrands,
          blends,
          adjust,
          overrides: saveOverrides(editor.overrides),
        },
      },
      thumbnail: chartThumbnail(
        chart.width,
        chart.height,
        chart.cells,
        chart.palette,
        240,
        fabricColour.rgb,
      ),
      createdAt: now,
      updatedAt: now,
    };
    try {
      await savePattern(pattern);
      navigate({ name: 'pattern', id: pattern.id }, true);
    } catch (e) {
      setError(`Save failed: ${String(e)}`);
      setSaving(false);
    }
  }, [
    chart,
    source,
    saving,
    title,
    fabric,
    crop,
    w,
    maxColours,
    dither,
    confetti,
    edits,
    activeBrands,
    fabricColour,
    blends,
    adjust,
    editor.overrides,
  ]);

  const size = finishedSizeCm(w, h, fabric);
  const selectedEntry = chart && selected !== null ? chart.palette[selected] : null;

  return (
    <div className="screen converter">
      <header className="topbar">
        <IconButton icon="back" label="Library" onClick={() => navigate({ name: 'library' })} />
        <input
          className="title-input"
          value={title}
          placeholder="Untitled"
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Title"
        />
        <div className="spacer" />
        {source && (
          <IconButton
            icon="image"
            label="Choose another image"
            onClick={() => fileRef.current?.click()}
          />
        )}
        <button
          type="button"
          className="btn primary"
          disabled={!chart || busy || saving}
          onClick={save}
        >
          <Icon name="check" size={20} /> Save
        </button>
      </header>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          void pickFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {!source ? (
        <div
          className="dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void pickFile(e.dataTransfer.files[0]);
          }}
        >
          <button type="button" className="dropzone-btn" onClick={() => fileRef.current?.click()}>
            <Icon name="image" size={48} />
            <span>Choose image</span>
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      ) : (
        <div className="split">
          <section className="stage">
            <div className="stage-tabs">
              <Segmented<View>
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: 'crop', label: <Icon name="crop" size={20} />, title: 'Crop' },
                  { value: 'colour', label: <Icon name="droplet" size={20} />, title: 'Colour' },
                  { value: 'symbol', label: <Icon name="symbol" size={20} />, title: 'Symbols' },
                ]}
              />
              {view !== 'crop' && (
                <button
                  type="button"
                  className={`chip compare-toggle ${compare ? 'on' : ''}`}
                  aria-pressed={compare}
                  onClick={() => setCompare((c) => !c)}
                  title="Compare with the original photo"
                >
                  <Icon name="compare" size={18} /> Compare
                </button>
              )}
              {busy && <span className="spinner" aria-label="Working" />}
            </div>
            {view !== 'crop' && chart && (
              <div className="tool-rail" role="toolbar" aria-label="Edit tools">
                {TOOLS.map((t) => (
                  <IconButton
                    key={t.tool}
                    icon={t.icon}
                    label={`${t.label} (${t.key.toUpperCase()})`}
                    active={editor.tool === t.tool}
                    onClick={() => editor.setTool(t.tool)}
                  />
                ))}
                <span className="tool-sep" />
                <IconButton
                  icon="undo"
                  label="Undo edit"
                  onClick={editor.undo}
                  disabled={!editor.canUndo || editor.hiddenEdits}
                />
                <IconButton
                  icon="redo"
                  label="Redo edit"
                  onClick={editor.redo}
                  disabled={!editor.canRedo || editor.hiddenEdits}
                />
              </div>
            )}
            {view === 'crop' ? (
              <Cropper
                url={source.url}
                aspect={source.canvas.width / source.canvas.height}
                crop={crop}
                onChange={setCrop}
              />
            ) : model ? (
              <>
                <PatternCanvas
                  ref={canvasRef}
                  model={model}
                  options={renderOptions}
                  marking={editor.hiddenEdits ? null : editor.handlers}
                  fingerMarking
                  className={`tool-${editor.tool}`}
                  onView={(v) => {
                    viewRef.current = v;
                    compareRef.current?.setView(v);
                  }}
                />
                {compare && cropUrl && (
                  <CompareOverlay
                    ref={compareRef}
                    url={cropUrl}
                    width={model.width}
                    height={model.height}
                    view={viewRef.current}
                  />
                )}
                {editor.tool !== 'pan' &&
                  editor.tool !== 'eraser' &&
                  selected === null &&
                  !editor.hiddenEdits && (
                    <p className="stage-hint">Pick a thread from the list to paint with</p>
                  )}
              </>
            ) : (
              <div className="stage-empty">
                <span className="spinner" />
              </div>
            )}
          </section>

          <aside className="panel">
            <Field
              label="Width"
              value={`${w} × ${h}`}
              info="How many stitches across the pattern is (the height follows the picture's shape). More stitches show more detail, but make a bigger piece that takes longer to stitch."
            >
              <Slider
                label="Width in stitches"
                value={w}
                min={10}
                max={maxWidth}
                onChange={setWidth}
              />
            </Field>
            <Field
              label="Fabric"
              value={`${size.width.toFixed(1)} × ${size.height.toFixed(1)} cm`}
              info="The fabric's count: stitches per inch. Higher counts have smaller stitches, so the same pattern comes out smaller (the size shown). 14 is the usual choice to start with."
            >
              <Segmented<number>
                label="Fabric count"
                value={fabric}
                onChange={setFabric}
                options={FABRIC_COUNTS.map((c) => ({ value: c, label: `${c}` }))}
              />
            </Field>
            <Field
              label="Colours"
              value={chart ? `${chart.palette.length} / ${maxColours}` : maxColours}
              info="The most thread colours the pattern may use; each is at least one skein to buy. Often fewer are used: similar shades that match the same thread become one, and Cleanup drops colours left with only stray stitches. 'Slider up to' lets you allow more for detailed, photo-like pictures."
            >
              <Slider
                label="Maximum colours"
                value={Math.min(maxColours, colourLimit)}
                min={2}
                max={colourLimit}
                onChange={setMaxColours}
              />
              <div className="limit-row">
                <span className="muted">Slider up to</span>
                <Segmented<number>
                  label="Colour limit"
                  value={colourLimit}
                  options={COLOUR_LIMITS.map((v) => ({ value: v, label: v }))}
                  onChange={chooseColourLimit}
                />
              </div>
              {maxColours > 60 && (
                <p className="muted hint">
                  Over 60 colours means many skeins to buy; past {SYMBOLS.length} the chart uses
                  numbers as symbols.
                </p>
              )}
            </Field>
            {convertibleBrands.length > 1 && (
              <Field
                label="Thread brands"
                info="Which makers' threads to choose colours from. More brands give more shades, but you'll buy from more than one maker."
              >
                <div className="chips" role="group" aria-label="Thread brands">
                  {convertibleBrands.map((b) => {
                    const on =
                      activeBrands.includes(b.id) || (!activeBrands.length && b.id === 'DMC');
                    return (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={on}
                        className={`chip ${on ? 'on' : ''}`}
                        onClick={() => {
                          const cur = activeBrands.length ? activeBrands : ['DMC'];
                          const next = on ? cur.filter((x) => x !== b.id) : [...cur, b.id];
                          if (next.length) setBrands(next);
                        }}
                      >
                        {b.name}
                      </button>
                    );
                  })}
                </div>
              </Field>
            )}
            <div className="field row">
              <span
                className="field-label"
                title={
                  ownedCount < 2 ? 'Add threads to your stash (Threads, in the library) first' : ''
                }
              >
                Only threads I own
                <InfoTip label="Only threads I own">
                  Use only threads in your stash (Threads, in the library), so you can start without
                  buying anything. Needs at least two threads in the stash.
                </InfoTip>
                {ownedOnly && ownedCount < 2 && <span className="muted"> · stash is empty</span>}
              </span>
              <Toggle label="Only threads I own" checked={ownedOnly} onChange={setOwnedOnly} />
            </div>
            <Field
              label="Cleanup"
              value={confetti === 0 ? 'Off' : confetti}
              info="Removes 'confetti': specks of up to this many stitches of a colour, surrounded by other colours, are stitched in the colour around them instead. Each speck needs its own thread start, so they are slow and fiddly. Higher values tidy more but can lose fine detail; 0 is off. It rarely changes how many threads you need, since a colour only goes if every patch of it is a speck: use Colours for that."
            >
              <Slider
                label="Confetti cleanup threshold"
                value={confetti}
                min={0}
                max={8}
                onChange={setConfetti}
              />
            </Field>
            <div className="field row">
              <span className="field-label">
                Dither
                <InfoTip label="Dither">
                  Scatters stitches of neighbouring colours to suggest shades in between, like dots
                  in a printed photo. Smoother gradients, but far more lone stitches.
                </InfoTip>
              </span>
              <Toggle label="Dither" checked={dither} onChange={setDither} />
            </div>
            <div className="field row">
              <span className="field-label">
                Allow blends
                <InfoTip label="Allow blends">
                  Lets the pattern use two different threads together in the needle (one strand of
                  each) where that matches a colour noticeably better than any single thread.
                </InfoTip>
              </span>
              <Toggle label="Allow blends" checked={blends} onChange={setBlends} />
            </div>
            <Field
              label="Fabric colour"
              value={fabricColour.name}
              info="The colour of the fabric you'll stitch on. Unstitched areas show it, so the preview and PDF look like the finished piece. Dark fabric suits light, bright pictures."
            >
              <FabricPicker value={fabricColour} onChange={setFabricColour} />
            </Field>
            <AdjustPanel value={adjust} onChange={setAdjust} />
            {error && <p className="error">{error}</p>}

            {chart && (
              <>
                {quality && (
                  <QualityCard
                    report={quality}
                    palette={chart.palette}
                    counts={counts}
                    active={issueShown}
                    onHighlight={(h) => {
                      setIssueShown(h);
                      if (h) setSelected(null);
                    }}
                    onMerge={(from, into) => {
                      const a = editRef(chart.palette[from]);
                      const b = editRef(chart.palette[into]);
                      setEdits((all) => [
                        ...all,
                        { kind: 'merge', ...a, into: b.from, intoBlend: b.fromBlend },
                      ]);
                      setSelected(null);
                    }}
                  />
                )}
                {estimateInput && <EstimateCard chart={estimateInput} />}
                <div className="panel-head">
                  <span className="field-label">
                    Threads
                    <InfoTip label="Threads">
                      The threads in this pattern, most used first. Tap one to highlight it, then
                      replace it, merge it into another or leave it unstitched. Background leaves
                      the colour around the edge unstitched, letting the fabric show.
                    </InfoTip>
                  </span>
                  {background && (
                    <button
                      type="button"
                      className={`chip ${backgroundEdit ? 'on' : ''}`}
                      aria-pressed={!!backgroundEdit}
                      title={
                        backgroundEdit
                          ? 'Stitch the background again'
                          : 'Leave the colour around the edge unstitched'
                      }
                      onClick={() => {
                        setEdits((all) =>
                          backgroundEdit
                            ? all.filter((x) => x !== backgroundEdit)
                            : [...all, { kind: 'unstitch', ...editRef(background) }],
                        );
                        setSelected(null);
                      }}
                    >
                      <Icon name="hide" size={18} /> Background
                    </button>
                  )}
                  {(edits.length > 0 || editor.editCount > 0) && (
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        setEdits([]);
                        editor.clear();
                      }}
                    >
                      <Icon name="refresh" size={18} /> Reset
                    </button>
                  )}
                </div>
                {editor.hiddenEdits && (
                  <div className="notice">
                    <span>
                      {editor.editCount} hand edits were made at {editor.overrides.width} ×{' '}
                      {editor.overrides.height} and are hidden.
                    </span>
                    <div className="chips">
                      <button
                        type="button"
                        className="chip"
                        onClick={() => setWidth(editor.overrides.width)}
                      >
                        Back to {editor.overrides.width} wide
                      </button>
                      <button type="button" className="chip danger" onClick={editor.clear}>
                        Discard edits
                      </button>
                    </div>
                  </div>
                )}
                {unstitched.length > 0 && (
                  <div className="chips unstitched" aria-label="Unstitched threads">
                    <span className="field-label">Unstitched</span>
                    {unstitched.map((e) => {
                      const key = unstitchKey(e);
                      const applies = result?.palette.some((p) => paletteKey(p) === key);
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`chip ${applies ? '' : 'stale'}`}
                          title={applies ? 'Stitch again' : 'Not in this conversion; tap to remove'}
                          onClick={() => setEdits((all) => all.filter((x) => x !== e))}
                        >
                          <Icon name="undo" size={16} />
                          {e.from.brand === 'DMC' ? e.from.code : `${e.from.brand} ${e.from.code}`}
                          {e.fromBlend ? ` + ${e.fromBlend.code}` : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
                <KeyPanel
                  palette={chart.palette}
                  counts={counts}
                  selected={selected}
                  merging={merging}
                  onSelect={onSelect}
                  onMergeStart={() => setMerging(true)}
                  onReplace={() => setPicking(true)}
                  onUnstitch={() => {
                    if (selected === null) return;
                    setEdits((e) => [
                      ...e,
                      { kind: 'unstitch', ...editRef(chart.palette[selected]) },
                    ]);
                    setSelected(null);
                  }}
                  onCancel={() => setMerging(false)}
                />
              </>
            )}
          </aside>
        </div>
      )}

      {picking && selectedEntry && (
        <ThreadPicker
          near={selectedEntry.rgb}
          exclude={threadKey(selectedEntry.thread)}
          brand={selectedEntry.thread.brand}
          onClose={() => setPicking(false)}
          onPick={(t) => {
            setEdits((e) => [
              ...e,
              {
                kind: 'replace',
                ...editRef(selectedEntry),
                to: { brand: t.brand, code: t.code, name: t.name, rgb: t.rgb },
              },
            ]);
            setPicking(false);
            // Keep the replaced entry selected (merging into an existing thread removes it).
            const exists = chart!.palette.some((p) => paletteKey(p) === threadKey(t));
            if (exists) setSelected(null);
          }}
        />
      )}
    </div>
  );
}
