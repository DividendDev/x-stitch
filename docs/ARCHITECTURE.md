# Architecture

## Tree

```
x-stitch/
├─ .github/workflows/deploy.yml     GitHub Pages build + deploy
├─ docs/ARCHITECTURE.md             this file
├─ public/                          favicon.svg, icons/*.png, apple-touch-icon.png
├─ scripts/gen-icons.mjs            dependency-free PNG icon generator
├─ src/
│  ├─ core/                         pure TS, no DOM, no React
│  │  ├─ color/      convert.ts (sRGB ⇄ linear ⇄ XYZ ⇄ Lab), ciede2000.ts
│  │  ├─ palette/    threads.ts (Thread types, DMC loader), snap.ts (nearest thread)
│  │  ├─ quantize/   rng.ts (seeded PRNG), kmeans.ts (weighted k-means++ in Lab)
│  │  ├─ image/      raster.ts, resize.ts (area-average), dither.ts (Floyd–Steinberg), confetti.ts
│  │  ├─ pattern/    model.ts (Pattern/Progress types), symbols.ts, edits.ts (merge/replace),
│  │  │              stats.ts (counts, finished size, skeins)
│  │  ├─ progress/   tracker.ts (done-state + per-colour counts), history.ts (undo/redo),
│  │  │              fill.ts (contiguous region), line.ts (Bresenham)
│  │  ├─ view/       viewport.ts (pan/zoom maths)
│  │  ├─ chart/      layout.ts (PDF page tiling with overlap)
│  │  ├─ backup/     codec.ts (library ⇄ JSON, typed arrays as base64)
│  │  └─ pipeline.ts convertImage(): resize → Lab → k-means → snap → dither? → confetti
│  ├─ workers/       convert.worker.ts, convertClient.ts (latest-wins job API)
│  ├─ data/          dmc.json
│  ├─ storage/       db.ts (Dexie schema), repo.ts, backup.ts (export/merge-restore), persist.ts
│  ├─ export/        pdf.ts (jsPDF, lazy-loaded), deliver.ts (share sheet / download)
│  ├─ ui/
│  │  ├─ app/        App.tsx, router.ts (hash routes), settings.ts, UpdatePrompt.tsx, exportPdf.ts
│  │  ├─ input/      PointerInput.ts (pen/touch/mouse → intents), keyboard.ts
│  │  ├─ canvas/     PatternCanvas.tsx, renderer.ts (overview bitmap + LRU tile cache, dirty tiles)
│  │  ├─ library/    LibraryScreen.tsx
│  │  ├─ converter/  ConverterScreen.tsx, Cropper.tsx, KeyPanel.tsx, ThreadPicker.tsx, image.ts
│  │  ├─ tracker/    TrackerScreen.tsx, ThreadDrawer.tsx
│  │  ├─ components/ Icon.tsx, Sheet.tsx, controls.tsx (buttons, slider, segmented, toggle)
│  │  └─ styles.css
│  └─ main.tsx
└─ tests/core/…                     mirrors src/core
```

## Data model

Format-agnostic: a pattern is a grid of palette indices plus a palette of thread
references. Nothing in it is specific to image conversion, so `.oxs` or PDF
importers only need to produce the same shape and set `source.kind`.

```ts
type ThreadRef = { brand: string; code: string }; // 'DMC', '310'

interface PaletteEntry {
  thread: ThreadRef;
  name: string;
  rgb: [number, number, number]; // display colour (importers may carry their own)
  symbol: string; // chart symbol, unique within pattern
}

interface Pattern {
  id: string;
  title: string;
  width: number; // stitches
  height: number;
  fabricCount: number; // stitches per inch
  palette: PaletteEntry[];
  cells: Uint16Array; // width*height palette indices, EMPTY = 0xffff
  source: { kind: 'image' | 'oxs' | 'pdf' | 'manual'; name?: string; settings?: unknown };
  thumbnail?: string; // PNG data URL
  createdAt: number;
  updatedAt: number;
}

interface Progress {
  patternId: string;
  done: Uint8Array; // width*height, 1 = stitched
  doneCount: number; // cached for the library
  parked: { x: number; y: number; paletteIndex: number }[];
  updatedAt: number;
}
```

IndexedDB (Dexie) tables: `patterns` (by id, updatedAt), `progress` (by patternId),
`settings` (key/value: fingerMarking, lastBackupAt, persistRequested).
Undo/redo history lives in memory per tracker session; every change is
autosaved to `progress` immediately (coalesced to one write per frame burst).

Backup file: `{ app: 'x-stitch', version: 1, exportedAt, patterns: [...], progress: [...] }`
with typed arrays encoded as base64.

## Rendering

`PatternRenderer` keeps a 1 px-per-cell overview bitmap holding each cell's fill
(solid when stitched, pale when not, dimmed outside the focus colour). Below ~6
device px per cell it just scales that bitmap. Above, it draws tiles rendered at
a bucketed resolution (6…128 px/cell, ~512 px tiles) with grid lines, symbols and
stitched crosses, cached in an LRU (24 Mpx budget). A changed cell rewrites one
overview pixel and drops only the tiles containing it. Tile rendering is capped
at ~6 ms per frame; tiles not yet rendered are drawn from the scaled overview,
so panning never blocks.

## Input

`PointerInput` turns Pointer Events into intents (mark start/move/end/cancel,
fill, pan, zoom, hover). Pen marks; touch pans and pinches (or marks with one
finger when enabled); touches are ignored while the pen is down. Mouse: left
marks, Shift+click fills, middle/right/Space-drag pans, wheel zooms at the
cursor. Long-press (pen or finger-marking) fills.
