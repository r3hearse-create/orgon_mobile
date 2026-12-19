import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MODULE_ORDER = [
  'src/grammar.ts',
  'src/bitboard.ts',
  'src/memory.ts',
  'src/network.ts',
  'src/spider.ts',
  'src/audio.ts',
  'src/pipeline.ts',
  'src/rosetta.ts',
  'src/pwa.ts',
  'src/renderer.ts',
  'src/main.ts',
];

function stripAndFlatten(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  let code = stripTypeScriptTypes(source, { mode: 'transform' });

  code = code.replace(/^import\s+[\s\S]*?from\s+['"]\.\/[^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, '');
  code = code.replace(/^[ \t]*\/\/.*$/gm, '');
  code = code.replace(/\/\*[\s\S]*?\*\//g, '');
  code = code.replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n');
  return `// --- ${path.relative(ROOT, filePath)} ---\n${code.trim()}`;
}

const css = fs.readFileSync(path.join(ROOT, 'src/styles.css'), 'utf8');
const bundledJs = [
  '(() => {',
  "'use strict';",
  ...MODULE_ORDER.map((rel) => stripAndFlatten(path.join(ROOT, rel))),
  '})();',
].join('\n');

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect x="6" y="6" width="180" height="180" rx="44" fill="#ffffff" stroke="#000000" stroke-width="10"/><circle cx="96" cy="96" r="52" fill="none" stroke="#000000" stroke-width="6" stroke-dasharray="10 8"/><circle cx="52" cy="96" r="18" fill="#ff0000" stroke="#000000" stroke-width="6"/><circle cx="96" cy="52" r="18" fill="#00b800" stroke="#000000" stroke-width="6"/><circle cx="140" cy="96" r="18" fill="#0000ff" stroke="#000000" stroke-width="6"/><circle cx="96" cy="140" r="18" fill="#ffffff" stroke="#000000" stroke-width="6"/></svg>`;
const faviconUri = `data:image/svg+xml,${encodeURIComponent(iconSvg)}`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>ORGON — WAVE·CPU v4 Zero-Weight ML &amp; Web Spider PWA</title>
  <meta name="description" content="Installable Local Phone PWA for 500k-1M node Circle-Ring outward-branching Zero-Weight AI with Exact Positional INHIBIT, Chiral Coordinate Descent, ±64 Subtractive Residual Cascade, D/A/C Neuromodulators, and Foveal Web Spider." />
  <meta name="theme-color" content="#ffffff" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="ORGON" />
  <link rel="manifest" href="./manifest.webmanifest" />
  <link rel="icon" href="${faviconUri}" />
  <link rel="apple-touch-icon" href="./icon.svg" />
  <style>
${css}
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
${bundledJs}
  </script>
</body>
</html>
`;

const manifest = {
  name: 'ORGON — WAVE·CPU v4',
  short_name: 'ORGON',
  description: 'Zero-Weight Pure INHIBIT Wave CPU, ±64 Residual Cascade & Foveal Web Spider',
  start_url: './index.html',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [
    {
      src: './icon.svg',
      sizes: 'any',
      type: 'image/svg+xml',
      purpose: 'any maskable',
    },
  ],
};

const swJs = `const CACHE_NAME = 'orgon-mobile-v5.3.1-cache';
const ASSETS = ['./', './index.html', './wave-cpu.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((resp) => {
        const copy = resp.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
        return resp;
      })
      .catch(() => caches.match(event.request)),
  );
});
`;

const distDir = path.join(ROOT, 'dist');
fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'wave-cpu.html'), html, 'utf8');
fs.writeFileSync(path.join(distDir, 'index.html'), html, 'utf8');
fs.writeFileSync(path.join(distDir, 'icon.svg'), iconSvg, 'utf8');
fs.writeFileSync(path.join(distDir, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2), 'utf8');
fs.writeFileSync(path.join(distDir, 'sw.js'), swJs, 'utf8');

console.log(`Bundled v2 PWA in ${distDir} (HTML ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
