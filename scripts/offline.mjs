import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const base = process.env.VITE_BASE_PATH || '/';
if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base)) throw new Error('Invalid VITE_BASE_PATH');
const shell = await readFile('dist/index.html', 'utf8');
const tools = JSON.parse(await readFile('src/tools/metadata.json', 'utf8'));

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory() ? walk(`${dir}/${entry.name}`) : `${dir}/${entry.name}`
    )
  );
  return files.flat();
}
const digest = (value) => createHash('sha256').update(value).digest('hex');
// Only resources, not mutable HTML aliases or the manifest itself, may be bulk cached.
const files = (await walk('dist'))
  .filter(
    (path) =>
      !path.endsWith('.html') &&
      !path.endsWith('sw.js') &&
      !path.endsWith('offline-manifest.json') &&
      !path.startsWith('dist/offline/') &&
      !path.endsWith('.nojekyll')
  )
  .sort();
const hashes = await Promise.all(files.map(async (path) => [path, digest(await readFile(path))]));
const shellHash = digest(shell);
const version = 'v3-' + digest(JSON.stringify([base, shellHash, hashes])).slice(0, 24);
const prefix = `devkit-${base.replace(/[^a-zA-Z0-9-]/g, '_')}-`;
const directory = `offline/${version}/`;
const manifest = JSON.stringify({ version, files: files.map((path) => base + path.slice(5)) });
// A version-addressed .txt avoids Pages' pretty-URL redirects for .html.
await mkdir(`dist/${directory}`, { recursive: true });
await writeFile(`dist/${directory}shell.txt`, shell);
await writeFile(`dist/${directory}manifest.json`, manifest);
await writeFile('dist/offline-manifest.json', manifest);

// Pages 不提供 SPA rewrite；为每个稳定工具路由写入静态入口，刷新也返回 200。
for (const { slug } of tools) {
  const path = `dist/tools/${slug}`;
  await mkdir(path, { recursive: true });
  await writeFile(`${path}/index.html`, shell);
}
await writeFile('dist/404.html', shell);
await writeFile('dist/.nojekyll', '');
await writeFile(
  'dist/sw.js',
  `const ROOT=${JSON.stringify(base)};
const PREFIX=${JSON.stringify(prefix)};
const CACHE=${JSON.stringify(prefix + version)};
const SHELL=${JSON.stringify(base + directory + 'shell.txt')};
const MANIFEST=${JSON.stringify(base + directory + 'manifest.json')};
const SHELL_HASH=${JSON.stringify(shellHash)};
const MANIFEST_HASH=${JSON.stringify(digest(manifest))};

// Only the worker writes these version-addressed entries. A 200 fallback or
// delayed CDN response with another build's bytes must never poison a cache.
async function verified(cache, key, expected, required = false) {
  if (required && !cache) throw Error('Offline cache unavailable');
  const hit = await cache?.match(key, { ignoreVary: true }).catch(() => undefined);
  if (hit) return hit;
  const response = await fetch(key, { cache: 'reload' });
  if (!response.ok || response.redirected) throw Error('Offline generation unavailable');
  const bytes = await response.clone().arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== expected) throw Error('Offline generation mismatch');
  if (required) await cache.put(key, response.clone());
  else await cache?.put(key, response.clone()).catch(() => undefined);
  return response;
}
function html(response) {
  const headers = new Headers(response.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const names = await caches.keys();
  const cache = await caches.open(CACHE);
  await Promise.all([
    verified(cache, SHELL, SHELL_HASH, true),
    verified(cache, MANIFEST, MANIFEST_HASH, true),
  ]);
  // Recover first-generation redirected caches; later updates require consent.
  if (!names.some(name => name.startsWith(PREFIX + 'v2-') || name.startsWith(PREFIX + 'v3-'))) {
    for (const name of names.filter(name => name.startsWith(PREFIX))) {
      const previous = await caches.open(name);
      const index = await previous.match(ROOT + 'index.html', { ignoreVary: true });
      if (index?.redirected) {
        await self.skipWaiting();
        break;
      }
    }
  }
})()));

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  const navigate = event.request.mode === 'navigate';
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    if (navigate) {
      try {
        return html(await verified(cache, SHELL, SHELL_HASH));
      } catch {
        // If the user cleared offline resources and this build is no longer
        // hosted, allow an online recovery but never cache its mutable shell.
        const response = await fetch(ROOT, { cache: 'reload' });
        return response.redirected ? html(response) : response;
      }
    }
    if (url.pathname === ROOT + 'offline-manifest.json') {
      // Restore a verified shell after explicit cache clearing before reporting
      // offline success. Manual bulk downloads cannot overwrite either entry.
      const [, manifest] = await Promise.all([
        verified(cache, SHELL, SHELL_HASH, true),
        verified(cache, MANIFEST, MANIFEST_HASH, true),
      ]);
      return manifest;
    }
    if (url.pathname.startsWith(ROOT + 'offline/')) return fetch(event.request);
    const hit = await cache?.match(event.request, { ignoreVary: true }).catch(() => undefined);
    if (hit) return hit;
    const response = await fetch(event.request);
    if (response.ok && cache) {
      await cache.put(event.request, response.clone()).catch(() => undefined);
    }
    return response;
  })());
});`
);
console.log(`Offline manifest: ${files.length} local resources; base: ${base}`);
