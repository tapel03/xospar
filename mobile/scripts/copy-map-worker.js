// Copies MapLibre's web worker into public/, so the web build serves it at /maplibre-gl-worker.mjs.
// (MapLibre looks for the worker next to its own script, which Expo's bundle does not provide.)
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'node_modules', 'maplibre-gl', 'dist', 'maplibre-gl-worker.mjs');
const dst = path.join(__dirname, '..', 'public', 'maplibre-gl-worker.mjs');
if (fs.existsSync(src)) { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
