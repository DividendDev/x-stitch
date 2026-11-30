import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyEdits, type ColourEdit } from '../../core/pattern/edits';
import { FABRIC_COUNTS, threadKey, type Pattern } from '../../core/pattern/model';
import { countByColour, finishedSizeCm } from '../../core/pattern/stats';
import { DEFAULT_SETTINGS, heightForWidth, type ConvertResult } from '../../core/pipeline';
import { savePattern, newId } from '../../storage/repo';
import { CancelledError, ConvertClient } from '../../workers/convertClient';
import { navigate } from '../app/router';
import { useSetting } from '../app/settings';
import { useThreadLibrary } from '../app/threads';
import { PatternCanvas } from '../canvas/PatternCanvas';
import type { RenderOptions } from '../canvas/renderer';
import { Field, IconButton, Segmented, Slider, Toggle } from '../components/controls';
import { Icon } from '../components/Icon';
import { Cropper } from './Cropper';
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
import { ThreadPicker } from './ThreadPicker';

type View = 'crop' | 'colour' | 'symbol';
const MAX_SIDE = 400;

export function ConverterScreen() {
  const [source, setSource] = useState<SourceImage | null>(null);
  const [crop, setCrop] = useState<Crop>(FULL_CROP);
  const [width, setWidth] = useState(120);
  const [fabric, setFabric] = useState<number>(14);
  const [maxColours, setMaxColours] = useState(DEFAULT_SETTINGS.maxColours);
  const [dither, setDither] = useState(DEFAULT_SETTINGS.dither);
  const [confetti, setConfetti] = useState(DEFAULT_SETTINGS.confetti);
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
  const threadList = useMemo(() => {
    const ids = brandKey ? brandKey.split('|') : ['DMC'];
    if (ids.length === 1 && ids[0] === 'DMC') return undefined;
    return lib.threads(ids).map((t) => ({
      brand: t.brand,
      code: t.code,
      name: t.name,
      rgb: [...t.rgb] as [number, number, number],
    }));
  }, [lib, brandKey]);
  const clientRef = useRef<ConvertClient | null>(null);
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
  }, [source, crop, w, h, maxColours, dither, confetti, threadList]);

  const chart = useMemo(() => (result ? applyEdits(result, edits) : null), [result, edits]);
  const counts = useMemo(
    () => (chart ? countByColour(chart.cells, chart.palette.length) : []),
    [chart],
  );
  const renderOptions = useMemo<RenderOptions>(
    () => ({ mode: view === 'symbol' ? 'symbol' : 'colour', focus: selected }),
    [view, selected],
  );

  const pickFile = async (file: File | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const src = await loadImageFile(file);
      setSource(src);
      setCrop(FULL_CROP);
      setEdits([]);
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
      const from = chart.palette[selected].thread;
      const into = chart.palette[i].thread;
      setEdits((e) => [...e, { kind: 'merge', from, into }]);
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
      palette: chart.palette,
      cells: chart.cells,
      source: {
        kind: 'image',
        name: source.name,
        settings: { crop, width: w, maxColours, dither, confetti, edits, brands: activeBrands },
      },
      thumbnail: chartThumbnail(chart.width, chart.height, chart.cells, chart.palette),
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
              {busy && <span className="spinner" aria-label="Working" />}
            </div>
            {view === 'crop' ? (
              <Cropper
                url={source.url}
                aspect={source.canvas.width / source.canvas.height}
                crop={crop}
                onChange={setCrop}
              />
            ) : chart ? (
              <PatternCanvas model={chart} options={renderOptions} />
            ) : (
              <div className="stage-empty">
                <span className="spinner" />
              </div>
            )}
          </section>

          <aside className="panel">
            <Field label="Width" value={`${w} × ${h}`}>
              <Slider
                label="Width in stitches"
                value={w}
                min={10}
                max={maxWidth}
                onChange={setWidth}
              />
            </Field>
            <Field label="Fabric" value={`${size.width.toFixed(1)} × ${size.height.toFixed(1)} cm`}>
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
            >
              <Slider
                label="Maximum colours"
                value={maxColours}
                min={2}
                max={60}
                onChange={setMaxColours}
              />
            </Field>
            {convertibleBrands.length > 1 && (
              <Field label="Thread brands">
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
            <Field label="Cleanup" value={confetti === 0 ? 'Off' : confetti}>
              <Slider
                label="Confetti cleanup threshold"
                value={confetti}
                min={0}
                max={8}
                onChange={setConfetti}
              />
            </Field>
            <div className="field row">
              <span className="field-label">Dither</span>
              <Toggle label="Dither" checked={dither} onChange={setDither} />
            </div>
            {error && <p className="error">{error}</p>}

            {chart && (
              <>
                <div className="panel-head">
                  <span className="field-label">Threads</span>
                  {edits.length > 0 && (
                    <button type="button" className="chip" onClick={() => setEdits([])}>
                      <Icon name="refresh" size={18} /> Reset
                    </button>
                  )}
                </div>
                <KeyPanel
                  palette={chart.palette}
                  counts={counts}
                  selected={selected}
                  merging={merging}
                  onSelect={onSelect}
                  onMergeStart={() => setMerging(true)}
                  onReplace={() => setPicking(true)}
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
                from: selectedEntry.thread,
                to: { brand: t.brand, code: t.code, name: t.name, rgb: t.rgb },
              },
            ]);
            setPicking(false);
            // Keep the replaced entry selected (merging into an existing thread removes it).
            const exists = chart!.palette.some((p) => threadKey(p.thread) === threadKey(t));
            if (exists) setSelected(null);
          }}
        />
      )}
    </div>
  );
}
