# x-stitch

Cross-stitch pattern maker and stitch tracker: a Progressive Web App (Vite, React 19, TypeScript)
for Chrome/Edge on Windows and Safari on iPad with an Apple Pencil. It works offline after the
first load; data stays on the device in IndexedDB (Dexie) and can sync through the user's own
Google Drive. There is no backend.

**This repository is public on GitHub, and a push to `main` deploys the site to GitHub Pages.**

## Commands

```sh
npm test && npm run lint && npm run build    # the gate: run before every commit
npm run dev            # http://localhost:5173
npm run dev:https      # the same over HTTPS on the LAN, for the iPad (mkcert; see README.md)
npm run preview        # serve dist/ with the service worker active
npm run format         # prettier --write .
```

`npm run build` is `tsc -b && vite build`, so it is the type check too. Node 20+ (developed on 24).

## Rules

- Work on a branch, never on `main`. Never push, never force anything, never edit `.env*`.
- Run the gate before committing; if it fails and the fix is out of scope, commit nothing and say why.
- **Never read, print, copy, commit or describe anything under `private-data/`.** It is gitignored
  and holds thread-chart data that is not openly licensed. Nothing from it may reach the repo,
  the build, a test fixture, a commit message or a log. Luca-S, Anchor and Dimensions charts
  exist only in that local pack; DMC (`src/data/dmc.json`, CC BY 4.0) is the only bundled brand.
- Nothing private goes in the repo: no personal details, local paths, client IDs or tokens. The
  Google client ID comes from `VITE_GOOGLE_CLIENT_ID` (`.env.local`, or a repository variable in CI).
- **`src/core/` is pure TypeScript: no DOM, no React, no storage.** Randomness goes through the
  seeded PRNG in `core/quantize/rng.ts`. Each `src/core/<area>` has tests in `tests/core/<area>`.
- Saved data must keep loading. New `Pattern` / `Progress` fields are optional; a Dexie schema
  change needs a new version; backup file v1 and v2 must still restore.
- `core/backup/merge.ts` is the one merge rule for restore, sync and auto-backup (per record the
  newer `updatedAt` wins; a tombstone beats an older record). Do not add a second one.
- The service worker precaches the whole app: keep jsPDF lazy-loaded and add no runtime network
  dependency apart from Drive sync.
- New thread data needs an open licence and an entry in `src/data/NOTICE.md`.
- Check UI changes with both mouse and touch/pen in mind: pen marks, touch pans (see
  `ui/input/PointerInput.ts`), and in light and dark themes.

## Layout

- `src/core/` - colour maths, palette and brands, quantising, image pipeline, pattern model,
  progress and undo, chart and PDF layout, `.oxs` import, stats, stash, backup merge, sync engine
- `src/workers/` - the conversion worker and its latest-wins client
- `src/storage/` - Dexie schema and repo, backups, folder auto-backup, Drive sync (`sync/`)
- `src/export/` - PDF (jsPDF) and delivery (share sheet or download)
- `src/ui/` - screens: `library/`, `converter/`, `tracker/`, `threads/`, `stats/`; `canvas/` the
  renderer; `input/` pointer and keyboard; `app/` routing, settings, theme
- `tests/` - Vitest: `core/` mirrors `src/core`, plus `export/` and `storage/` (Drive store, mocked fetch)
- `scripts/` - `gen-icons.mjs`; `thread-pack/` builds the private pack (its inputs and output are
  in `private-data/`: do not run it or open them unless asked)
- `.github/workflows/deploy.yml` - the GitHub Pages build and deploy

## Read on demand

| Topic                                                                                         | File                                         |
| --------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Source tree file by file, data model, IndexedDB tables, backup format, sync, rendering, input | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| What the app does for the user, iPad HTTPS set-up, deploy, Drive sync set-up, attribution     | [README.md](README.md)                       |
| Licence and source of the bundled thread data                                                 | [src/data/NOTICE.md](src/data/NOTICE.md)     |
