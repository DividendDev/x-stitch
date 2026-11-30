# X-Stitch

Cross-stitch pattern maker and stitch tracker. A Progressive Web App that runs in
Chrome/Edge on Windows (installable as a desktop app) and on iPad Safari (Add to Home
Screen, Apple Pencil). Works fully offline after the first load; all data stays on the
device in IndexedDB.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the source tree and data model.

## Requirements

- Node.js 20+ (developed on 24)

## Run

```sh
npm install
npm run dev          # http://localhost:5173
```

### On the iPad over the home network

```sh
npm run dev:https    # https://<your-PC-LAN-IP>:5173
```

`vite-plugin-mkcert` creates a local certificate authority on first run and signs a
certificate for localhost and your LAN IPs. Safari only trusts it once the CA is
installed on the iPad:

1. Find the CA: mkcert keeps it in its CAROOT folder, on Windows
   `%LOCALAPPDATA%\mkcert\rootCA.pem`.
2. Send `rootCA.pem` to the iPad (AirDrop, email, OneDrive) and open it; install the
   profile under **Settings → General → VPN & Device Management**.
3. Enable it under **Settings → General → About → Certificate Trust Settings**.
4. Open `https://<PC-LAN-IP>:5173` in Safari. Allow port 5173 through Windows Firewall
   if it doesn't load.

## Test, lint, build

```sh
npm test             # Vitest unit tests (src/core)
npm run lint
npm run build        # type-check + production build into dist/
npm run preview      # serve dist/ locally (service worker active)
```

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` builds on every push to `main` and publishes `dist/` to
GitHub Pages with the base path `/<repo-name>/`.

1. Push the repo to GitHub.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main`; the site appears at `https://<user>.github.io/<repo-name>/`.

On the iPad open that URL in Safari → Share → **Add to Home Screen**. On Windows open it in
Chrome/Edge → install icon in the address bar.

## Using it

| Action                  | Apple Pencil / touch | Mouse / keyboard                      |
| ----------------------- | -------------------- | ------------------------------------- |
| Mark / unmark stitch    | Pencil tap           | Left click                            |
| Mark a run              | Pencil drag          | Left drag                             |
| Fill same-colour region | Pencil long-press    | Shift+click                           |
| Pan                     | One finger           | Middle/right drag, Space+drag         |
| Zoom                    | Pinch                | Wheel (around cursor), `+` / `-`      |
| Fit to screen           | Fit button           | `0`                                   |
| Undo / redo             | Buttons              | Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z)        |
| Focus colour            | Tap a thread         | `F` (colour under cursor), Esc clears |
| Parking marker          | Flag tool, then tap  | `P` toggles the tool                  |

Fingers never mark unless **Settings → Finger marks stitches** is on (for use
without a Pencil); then one finger marks and two fingers pan/zoom.

A stroke that starts on a stitched cell unmarks along its path; one that starts on
an unstitched cell marks. With a focus colour set, only that colour is marked.

Stats: tap the percentage in the tracker for that pattern (stitches done and
remaining, colours to do, thread length and skeins, pace, time stitched, time to
finish, last 14 days), or the chart button in the library for totals across all
patterns. Time counts stitching sessions: marks less than 5 minutes apart join one
session, so idle time with the app open is not counted.

PDF export (tracker printer button, or library card menu → PDF): cover with
preview and page map, key with DMC codes, names, stitch counts and skeins
(2 strands, 8 m skeins, 20 % allowance), then A4 chart pages, 60 × 84 stitches
each, with 10 × 10 grid lines, 2 overlapping rows/columns shaded, and centre
arrows.

## Offline and updates

The service worker precaches the whole app (including the conversion worker and the
PDF library) on first load, so it works with no network afterwards. When a new
version is deployed an **Update** button appears; tapping it reloads into the new
version. Patterns and progress are never touched by updates.

## Data

- `src/data/dmc.json` — DMC stranded cotton palette (code, name, approximate sRGB). RGB
  values are the commonly published screen approximations; check against a physical
  shade card for critical matches. Codes 3880–3895 are not included yet.
- Backups: Library → backup button saves a JSON file with every pattern and its progress.
  Restore merges by pattern id; for each pattern the newer copy (and newer progress) wins,
  so restoring an old backup never discards newer stitching.
