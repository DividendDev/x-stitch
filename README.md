# X-Stitch

Cross-stitch pattern maker and stitch tracker. A Progressive Web App that runs in
Chrome/Edge on Windows (installable as a desktop app) and on iPad Safari (Add to Home
Screen, Apple Pencil). Works fully offline after the first load. Data stays on the
device in IndexedDB, and can optionally sync between devices through your own Google
Drive.

- Turn a photo into a chart in DMC or another brand you've loaded, with blends,
  image adjustments, fabric colour, hand edits and a before/after view.
- Import `.oxs` (Open Cross Stitch) pattern files with full, half, quarter,
  three-quarter and petite stitches, backstitch and French knots.
- Track stitching with an Apple Pencil or mouse, including part stitches,
  backstitch and knots, with persistent undo, rulers, a crosshair, page outlines and
  dark mode.
- Stats, a daily goal, progress photos, a thread stash and shopping lists.
- PDF charts in A4 or US Letter, at several square sizes, in symbols, symbols on
  colour or colour blocks.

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
npm test             # Vitest unit tests (tests/)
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

### Tracker

| Action                   | Apple Pencil / touch | Mouse / keyboard                      |
| ------------------------ | -------------------- | ------------------------------------- |
| Mark / unmark stitch     | Pencil tap           | Left click                            |
| Mark a run               | Pencil drag          | Left drag                             |
| Fill same-colour region  | Pencil long-press    | Shift+click                           |
| Mark backstitch / knots  | Lines tool, then tap | `L` toggles the Lines tool            |
| Next unstitched (colour) | Next button          | `N`                                   |
| Pan                      | One finger           | Middle/right drag, Space+drag         |
| Zoom                     | Pinch                | Wheel (around cursor), `+` / `-`      |
| Fit to screen            | Fit button           | `0`                                   |
| Undo / redo              | Buttons              | Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z)        |
| Focus colour             | Tap a thread         | `F` (colour under cursor), Esc clears |
| Parking marker           | Flag tool, then tap  | `P` toggles the tool                  |

Fingers never mark unless **Finger marks stitches** is on (for use without a Pencil);
then one finger marks and two fingers pan/zoom.

A stroke that starts on a stitched cell unmarks along its path; one that starts on
an unstitched cell marks. With a focus colour set, only that colour is marked.
Tapping a cell marks its full and part stitches together. Undo survives closing the
app (the last 300 changes per pattern).

The tracker's Settings sheet has rulers, a highlight on the row and column under the
Pencil or cursor, printed page outlines matching the pattern's PDF settings, symbol
size and bold symbols, and the colour theme (system, light or dark).

### Converter

Tools: Move (`V`), Pencil (`B`), Pick colour (`I`), Eraser (`E`, leaves cells
unstitched) and Fill (`G`). Hand edits are remembered by thread, so they survive
changing the colour count or adjustments; changing the size asks before dropping them.

- **Allow blends:** two threads in one needle (one strand each) when that matches a
  colour noticeably better than any single thread.
- **Adjust:** brightness, contrast, saturation and gamma before conversion.
- **Fabric colour** and **Background**: leave the colour covering most of the border
  unstitched; any colour in the key can be left unstitched.
- **Compare:** drag the divider to see the photo under the chart.
- **Threads:** convert to DMC and/or any loaded brand; **Only threads I own** uses
  the stash.

### Stats, goal and photos

Tap the percentage in the tracker for that pattern's stats: stitches and backstitch
done, colours to do, thread length and skeins, pace, time stitched, time to finish
and the last 14 days. The chart button in the library shows totals across all
patterns. Time counts stitching sessions: marks less than 5 minutes apart join one
session, so idle time with the app open is not counted.

Set a **Daily goal** in Settings: the day chart shows it as a line, Today shows
progress towards it, and the streak counts days that reach it. **Progress photos**
(stats sheet → Add photo) are stored on the device at up to 1600 px.

### Threads, stash and shopping list

The spool button in the library opens the thread stash: skeins owned per thread,
by brand. A pattern's **Shopping list** (library card menu, or the tracker stats
sheet) lists the skeins still to buy; tick a row when you've bought it to add it to
the stash, or copy/share the list.

**Change threads** (library card menu) swaps a pattern to another brand using the
brand's official equivalents where known, otherwise the nearest colour, and shows
the colour difference of each swap first. **Show equivalents in** (library Settings) adds a
second brand's codes to the key and the tracker drawer; the PDF export has its own
choice.

### PDF

Tracker printer button, or library card menu → PDF. Choose paper (A4 or US Letter),
square size (2.5, 3, 3.5 or 4.5 mm for large print) and style (symbols, symbols on
colour, colour blocks). The PDF has a cover with a preview and page map; a key with
codes, names, stitch counts and skeins (2 strands, 8 m skeins, 20 % allowance), plus
blends, backstitch and knots; then chart pages with 10 × 10 grid lines, two
overlapping rows/columns shaded, and centre arrows. Options are saved per pattern.

### Importing patterns

**New → Open a pattern file (.oxs)** imports Open Cross Stitch files written by
WinStitch/MacStitch, XSPro, Embroiderly and others. A preview shows the size, fabric,
colours and anything that couldn't be imported (beads and special stitches are
skipped). Threads are matched to your loaded thread charts; otherwise the file's
own colours are kept.

## Thread brands

DMC is built in. Luca-S, Anchor and Dimensions charts can be loaded per device
(Settings → Thread charts → Import chart) from a private thread pack. Their data is
not openly licensed, so it is never committed or deployed: the raw sources and the
built pack live in the gitignored `private-data/` folder.

To build the pack, collect the sources listed at the top of
`scripts/thread-pack/build.ts` into `private-data/raw/`, then:

```sh
npm run thread-pack    # writes private-data/x-stitch-thread-pack.json
```

Import that file once; Drive sync and backups carry it to other devices. A simple
CSV (`code,name,hex[,dmc]`, one thread per line) can be imported as a brand too.

## Backups and sync

- **Back up** (library) saves one JSON file with every pattern, its progress, thread
  charts and stash (and photos if **Include progress photos** is on). **Restore**
  merges: for each record the newer copy wins, so an old backup never discards newer
  stitching.
- **Automatic backups** (Settings → Backups, Chrome/Edge on a computer): pick a folder
  and a backup is written each day the library changes; the last seven are kept.
  Browsers ask again for access after a restart, shown as a Reconnect banner.
- **Google Drive sync** (Settings → Sync) keeps devices in step through a hidden
  app-data folder in your Drive that only this app can see. It syncs on launch, every
  two minutes while open, when the app is put away, and on **Sync now**. A pattern
  open in the tracker isn't changed under you: newer copies from other devices arrive
  when you close it. Google sign-in lasts about an hour; after that, tap Reconnect.

### Setting up Drive sync

Sync needs a free Google OAuth client ID, which you create once:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project.
2. **APIs & Services → Library**: enable the **Google Drive API**.
3. **Google Auth Platform** (OAuth consent screen): choose **External**, fill in the
   app name and your email. Under **Data access** add the scope
   `https://www.googleapis.com/auth/drive.appdata`. Under **Audience** leave the app
   in **Testing** and add your Google account as a test user.
4. **Clients → Create client → Web application**. Under **Authorized JavaScript
   origins** add your site's origin (e.g. `https://<user>.github.io`) and
   `http://localhost:5173`. No redirect URIs are needed.
5. Copy the client ID. On GitHub: **Settings → Secrets and variables → Actions →
   Variables → New repository variable** named `GOOGLE_CLIENT_ID`, then push to
   redeploy. For local development put `VITE_GOOGLE_CLIENT_ID=<id>` in `.env.local`.

Without a client ID the Sync section explains that sync isn't set up; everything
else works the same.

## Offline and updates

The service worker precaches the whole app (including the conversion worker and the
PDF library) on first load, so it works with no network afterwards. When a new
version is deployed an **Update** button appears; tapping it reloads into the new
version. Patterns and progress are never touched by updates.

## Data and attribution

- `src/data/dmc.json`: DMC stranded cotton, 489 colours, from
  [makebead/craft-color-codes](https://github.com/makebead/craft-color-codes)
  ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); see
  [src/data/NOTICE.md](src/data/NOTICE.md). Colours are screen approximations, so
  check a physical shade card for critical matches. The legacy codes 3880–3895 have
  no published colour values and are not included.
- The `.oxs` reader follows Ursa Software's format description and the community
  notes in [embroidery-space/xsp-specs](https://github.com/embroidery-space/xsp-specs)
  (MIT).
- Thread codes and names are trademarks of their manufacturers.
