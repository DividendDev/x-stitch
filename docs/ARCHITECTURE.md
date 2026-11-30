# Architecture

## Tree

```
x-stitch/
├─ .github/workflows/deploy.yml     GitHub Pages build + deploy (GOOGLE_CLIENT_ID variable)
├─ docs/ARCHITECTURE.md             this file
├─ public/                          favicon.svg, icons/*.png, apple-touch-icon.png
├─ private-data/                    gitignored: restricted thread sources and the built pack
├─ scripts/
│  ├─ gen-icons.mjs                 dependency-free PNG icon generator
│  └─ thread-pack/                  build.ts + run.mjs: private thread pack builder
├─ src/
│  ├─ core/                         pure TS, no DOM, no React
│  │  ├─ color/      convert.ts (sRGB ⇄ linear ⇄ XYZ ⇄ Lab), ciede2000.ts
│  │  ├─ palette/    threads.ts (Thread, DMC), snap.ts (nearest thread), blend.ts (two-thread
│  │  │              mixes), brands.ts (ThreadLibrary: brands, lookups, equivalents),
│  │  │              charts.ts, pack.ts (thread pack / CSV), codes.ts, switchBrand.ts
│  │  ├─ quantize/   rng.ts (seeded PRNG), kmeans.ts (weighted k-means++ in Lab)
│  │  ├─ image/      raster.ts, resize.ts, adjust.ts (brightness/contrast/saturation/gamma),
│  │  │              dither.ts (Floyd–Steinberg), confetti.ts
│  │  ├─ pattern/    model.ts (Pattern/Progress types), symbols.ts, edits.ts (merge/replace,
│  │  │              unstitch, hand-edit overrides), stats.ts (counts, size, skeins)
│  │  ├─ progress/   tracker.ts (done state for cells, part stitches, lines and knots;
│  │  │              per-colour counts; history codec; nearestUndone), history.ts (undo/redo),
│  │  │              fill.ts (contiguous region), line.ts (Bresenham), carry.ts (progress
│  │  │              onto an edited pattern)
│  │  ├─ chart/      layout.ts (page tiling), pdfLayout.ts (paper × square size → grid),
│  │  │              lineIndex.ts (spatial index for backstitch and knots)
│  │  ├─ import/     xml.ts (small lenient XML reader), oxs.ts (Open Cross Stitch → Pattern)
│  │  ├─ stats/      sessions.ts (stitching sessions, days, streaks), stats.ts,
│  │  │              estimate.ts (thread cost and stitching time)
│  │  ├─ stash/      stash.ts (thread usage, shopping list)
│  │  ├─ backup/     codec.ts (library ⇄ JSON), merge.ts (newest-wins merge, tombstones, diff),
│  │  │              rotation.ts (daily file names, pruning, content stamp)
│  │  ├─ sync/       engine.ts (two-way sync against any RemoteStore)
│  │  ├─ view/       viewport.ts (pan/zoom maths)
│  │  └─ pipeline.ts convertImage(): adjust → resize → Lab → k-means → snap (blends?) →
│  │                 dither? → confetti
│  ├─ workers/       convert.worker.ts, convertClient.ts (latest-wins job API)
│  ├─ data/          dmc.json, NOTICE.md
│  ├─ storage/       db.ts (Dexie schema), repo.ts, backup.ts (export/merge-restore),
│  │                 autoBackup.ts (folder backups), persist.ts,
│  │                 sync/ (drive.ts Drive REST store, auth.ts Google sign-in, sync.ts scheduling)
│  ├─ export/        pdf.ts (jsPDF, lazy-loaded), deliver.ts (share sheet / download)
│  ├─ ui/
│  │  ├─ app/        App.tsx, router.ts (hash routes), settings.ts, theme.ts, threads.ts,
│  │  │              stash.ts, backupFolder.ts, driveSync.ts, exportPdf.ts, UpdatePrompt.tsx
│  │  ├─ input/      PointerInput.ts (pen/touch/mouse → intents), keyboard.ts
│  │  ├─ canvas/     PatternCanvas.tsx, renderer.ts (overview bitmap + LRU tile cache)
│  │  ├─ library/    LibraryScreen.tsx, SettingsSheet.tsx (+ Sync/Backup sections),
│  │  │              ImportSheet.tsx, ChangeThreadsSheet.tsx, LibraryStatsSheet.tsx
│  │  ├─ converter/  ConverterScreen.tsx, useChartEditor.ts (hand edits), Cropper.tsx,
│  │  │              KeyPanel.tsx, ThreadPicker.tsx, AdjustPanel.tsx, FabricPicker.tsx,
│  │  │              CompareOverlay.tsx, image.ts
│  │  ├─ tracker/    TrackerScreen.tsx, ThreadDrawer.tsx, StatsSheet.tsx
│  │  ├─ threads/    ThreadsScreen.tsx (stash), ShoppingListSheet.tsx
│  │  ├─ stats/      DayChart.tsx, StatTile.tsx, PhotoStrip.tsx, photo.ts, format.ts
│  │  ├─ components/ Icon.tsx, Sheet.tsx, controls.tsx, ExportSheet.tsx, ThreadLabel.tsx
│  │  └─ styles.css
│  └─ main.tsx
└─ tests/                           core/… mirrors src/core; storage/ (Drive store, mocked fetch)
```

## Data model

Format-agnostic: a pattern is a grid of palette indices, optional lists of
smaller stitches, and a palette of thread references. Importers (`.oxs` today)
produce the same shape and set `source.kind`. Every v2 field is optional, so
patterns saved before them load unchanged.

```ts
type ThreadRef = { brand: string; code: string }; // 'DMC', '310'

interface PaletteEntry {
  thread: ThreadRef;
  name: string;
  rgb: [number, number, number]; // display colour (a blend: the mix of both threads)
  symbol: string; // chart symbol, unique within the pattern
  blend?: { thread: ThreadRef; name: string; rgb: RGBTuple }; // one strand of each
  strands?: number; // default 2
}

interface Pattern {
  id: string;
  title: string;
  width: number; // stitches
  height: number;
  fabricCount: number; // stitches per inch
  palette: PaletteEntry[];
  cells: Uint16Array; // width*height palette indices, EMPTY = 0xffff
  partials?: PartStitch[]; // { x, y, palette, kind: half|quarter|threeQuarter|petite, dir?, corner? }
  backstitches?: Backstitch[]; // { x1, y1, x2, y2, palette } in cell units (fractions allowed)
  knots?: Knot[]; // { x, y, palette } in cell units
  fabric?: { name: string; rgb: RGBTuple }; // default white
  source: { kind: 'image' | 'oxs' | 'pdf' | 'manual'; name?: string; settings?: unknown };
  thumbnail?: string; // PNG data URL
  draft?: boolean; // saved from the converter to finish later
  createdAt: number;
  updatedAt: number;
}

interface Progress {
  patternId: string;
  done: Uint8Array; // width*height, 1 = stitched
  doneCount: number; // cached for the library
  partialsDone?: Uint8Array; // parallel to partials / backstitches / knots
  backDone?: Uint8Array;
  knotsDone?: Uint8Array;
  parked: { x: number; y: number; paletteIndex: number }[];
  sessions?: Session[]; // stitching sessions for stats
  updatedAt: number;
}
```

In the tracker, `ProgressState` keeps one flat done-array: cells, then part
stitches, then backstitches, then knots. A change is a list of item indices, so
undo, autosave and per-colour counts treat every stitch kind alike.

IndexedDB (Dexie v2) tables: `patterns`, `progress`, `settings` (key/value),
`threadCharts` (imported brands), `stash` (skeins per thread key), `history`
(persisted undo, last 300 changes per pattern), `photos` (progress photos as
Blobs) and `deleted` (tombstones, so deletions sync).

The picture an image pattern was made from is kept as a `photos` row with
`role: 'source'` (JPEG, or PNG if it has transparency), so backups and sync carry
it like any photo; with `source.settings` it lets the converter reopen a pattern
(`#/edit/<id>`). Updating a pattern carries progress over with
`carryProgress`: a done stitch stays done only where the same cell still has the
same thread; a size change starts afresh. Stitching sessions are always kept.

Backup file v2: `{ app: 'x-stitch', version: 2, exportedAt, patterns, progress,
threadCharts, stash, photos, deleted }` with typed arrays and photos as base64.
Version 1 files still restore.

## Thread brands

`ThreadLibrary` holds DMC (bundled) plus imported charts. Each chart may list
official equivalents in other brands; `equivalents(ref, brand)` returns those
(best colour first) or else the nearest colour by CIEDE2000, with its ΔE. A
chart can be `derivedFrom` another brand (Dimensions: codes mapped to DMC), which
makes it useful for lookups but not for conversion. Restricted charts come from a
thread pack built locally into `private-data/` and are never in the repo or the
deployed site.

## Sync and backups

`core/backup/merge.ts` is the single merge rule for restore, sync and auto-backup:
per record the newer `updatedAt` wins; a tombstone wins over a record last
changed before the deletion. `core/sync/engine.ts` syncs with any `RemoteStore`:

1. List the remote folder. Each record is one file (`pattern.<id>.json`,
   `progress.<id>.json`, `chart.<id>.json`, `photo.<id>.json`, plus aggregate
   `stash.json` and `deleted.json`) with its version in file metadata.
2. Download only files newer than the local copy (aggregates: whose content stamp
   differs). Patterns open in the tracker are held back.
3. Merge and apply locally.
4. Upload records the remote lacks or has older, and delete remote files of
   records that no longer exist.

`storage/sync/drive.ts` implements `RemoteStore` on Google Drive's hidden
`appDataFolder` (scope `drive.appdata`). `storage/sync/sync.ts` decides when to
sync (launch, every 2 minutes while visible, when hidden, when back online, Sync
now) and tracks sign-in: tokens come from Google Identity Services and last about
an hour; renewing needs a tap (Reconnect).

`storage/autoBackup.ts` writes a daily backup file into a folder picked with the
File System Access API when the content stamp changed, keeping the newest seven.

## Rendering

`PatternRenderer` keeps a 1 px-per-cell overview bitmap holding each cell's fill
(solid when stitched, pale when not, faded towards the fabric outside the focus
colour). Below ~6 device px per cell it just scales that bitmap. Above, it draws
tiles rendered at a bucketed resolution (6…128 px/cell, ~512 px tiles) with grid
lines, symbols, part stitches and stitched crosses, cached in an LRU (24 Mpx
budget). A changed cell rewrites one overview pixel and drops only the tiles
containing it. Tile rendering is capped at ~6 ms per frame; tiles not yet rendered
are drawn from the scaled overview, so panning never blocks.

Backstitch and knots are drawn every frame on top of the tiles (dashed or a ring
when undone, solid when done), culled through `LineIndex`. Rulers, the row/column
highlight and page outlines are screen-space overlays. Colours come from a theme
(light/dark) and the pattern's fabric.

## Input

`PointerInput` turns Pointer Events into intents (mark start/move/end/cancel,
fill, pan, zoom, hover). Pen marks; touch pans and pinches (or marks with one
finger when enabled); touches are ignored while the pen is down. Mouse: left
marks, Shift+click fills, middle/right/Space-drag pans, wheel zooms at the
cursor. Long-press (pen or finger-marking) fills. In the Lines tool a tap or
drag marks the backstitch segments and knots it passes over.
