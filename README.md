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

## Data

- `src/data/dmc.json` — DMC stranded cotton palette (code, name, approximate sRGB). RGB
  values are the commonly published screen approximations; check against a physical
  shade card for critical matches. Codes 3880–3895 are not included yet.
- Backups: Library → backup button saves a JSON file with every pattern and its progress.
  Restore merges by pattern id.
