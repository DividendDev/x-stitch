// Builds private-data/x-stitch-thread-pack.json from the raw sources in
// private-data/raw. Bundles build.ts (which reuses src/core) with rolldown.
import { rolldown } from 'rolldown';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const out = 'node_modules/.tmp/thread-pack.mjs';
mkdirSync('node_modules/.tmp', { recursive: true });
const bundle = await rolldown({ input: 'scripts/thread-pack/build.ts', platform: 'node' });
await bundle.write({ file: out, format: 'esm' });
await import(pathToFileURL(out).href);
