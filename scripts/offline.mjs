import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const base = process.env.VITE_BASE_PATH || '/';
if (!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base)) throw new Error('Invalid VITE_BASE_PATH');
const shell = await readFile('dist/index.html', 'utf8');
const tools = JSON.parse(await readFile('src/tools/metadata.json', 'utf8'));
// Pages 不提供 SPA rewrite；为每个稳定工具路由写入静态入口，刷新也返回 200。
for (const { slug } of tools) {
  const directory = `dist/tools/${slug}`;
  await mkdir(directory, { recursive: true });
  await writeFile(`${directory}/index.html`, shell);
}
await writeFile('dist/404.html', shell);
await writeFile('dist/.nojekyll', '');

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory() ? walk(`${dir}/${entry.name}`) : `${dir}/${entry.name}`
    )
  );
  return files.flat();
}
const files = (await walk('dist')).filter(
  (path) => !path.endsWith('sw.js') && !path.endsWith('offline-manifest.json')
);
// A new cache generation isolates the old redirected index.html responses.
const version = 'v2-' + createHash('sha256').update(shell).digest('hex').slice(0, 12);
const prefix = `devkit-${base.replace(/[^a-zA-Z0-9-]/g, '_')}-`;
await writeFile(
  'dist/offline-manifest.json',
  JSON.stringify({ version, files: [base, ...files.map((path) => base + path.slice(5))] })
);
await writeFile(
  'dist/sw.js',
  `const ROOT=${JSON.stringify(base)};
const PREFIX=${JSON.stringify(prefix)};
const CACHE=${JSON.stringify(prefix + version)};

// Cloudflare redirects index.html to its directory URL. A redirected Response
// cannot be returned to a navigation request with redirect mode "manual".
function navigationResponse(response) {
  if (!response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

self.addEventListener('install', event => event.waitUntil((async () => {
  const names = await caches.keys();
  const cache = await caches.open(CACHE);
  await cache.addAll([ROOT, ROOT + 'favicon.svg', ROOT + 'offline-manifest.json']);

  // Recover clients stuck on the first cache generation without requiring
  // them to load the broken application and press its update button.
  // Subsequent normal updates still wait for the user's usual confirmation.
  if (!names.some(name => name.startsWith(PREFIX + 'v2-'))) {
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
  const key = navigate ? ROOT : event.request;
  event.respondWith((async () => {
    // The canonical directory URL is valid on both Cloudflare and GitHub Pages.
    // Every static tool entry contains the same app shell.
    const cache = await caches.open(CACHE).catch(() => null);
    const hit = await cache?.match(key, { ignoreVary: true }).catch(() => undefined);
    if (hit) return navigate ? navigationResponse(hit) : hit;
    const response = await fetch(navigate ? ROOT : event.request);
    if (response.ok && cache) {
      await cache.put(key, response.clone()).catch(() => undefined);
    }
    return navigate ? navigationResponse(response) : response;
  })());
});`
);
console.log(`Offline manifest: ${files.length} local resources; base: ${base}`);
