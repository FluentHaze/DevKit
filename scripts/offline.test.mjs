import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const generator = fileURLToPath(new URL('./offline.mjs', import.meta.url));

async function fixture(base, previous = []) {
  const dir = await mkdtemp(join(tmpdir(), 'devkit-offline-'));
  try {
    await mkdir(join(dir, 'dist'));
    await mkdir(join(dir, 'src/tools'), { recursive: true });
    await writeFile(join(dir, 'dist/index.html'), '<h1>DevKit</h1>');
    await writeFile(join(dir, 'dist/favicon.svg'), '<svg/>');
    await writeFile(join(dir, 'src/tools/metadata.json'), '[]');
    execFileSync(process.execPath, [generator], {
      cwd: dir,
      env: { ...process.env, VITE_BASE_PATH: base },
    });
    const manifest = JSON.parse(await readFile(join(dir, 'dist/offline-manifest.json'), 'utf8'));
    const prefix = 'devkit-' + base.replace(/[^a-zA-Z0-9-]/g, '_') + '-';
    const root = new globalThis.Response('<h1>DevKit</h1>');
    const cache = {
      addAll: vi.fn(async () => undefined),
      match: vi.fn(async (key) => (key === base ? root : undefined)),
      put: vi.fn(async () => undefined),
    };
    const redirect = { redirected: true };
    const oldCache = {
      match: vi.fn(async (key) => (key === base + 'index.html' ? redirect : undefined)),
    };
    const caches = {
      keys: vi.fn(async () => previous.map((version) => prefix + version)),
      open: vi.fn(async (name) => (name === prefix + manifest.version ? cache : oldCache)),
    };
    const events = new Map();
    const self = {
      location: { origin: 'https://example.test' },
      addEventListener: (name, handler) => events.set(name, handler),
      skipWaiting: vi.fn(async () => undefined),
      clients: { claim: vi.fn(async () => undefined) },
    };
    const fetch = vi.fn(async () => root);
    runInNewContext(await readFile(join(dir, 'dist/sw.js'), 'utf8'), {
      URL,
      Response: globalThis.Response,
      self,
      caches,
      fetch,
    });
    return { manifest, events, cache, self, fetch, root };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function install(worker) {
  let pending;
  worker.events.get('install')({ waitUntil: (promise) => (pending = promise) });
  await pending;
}

async function navigate(worker, path) {
  let pending;
  worker.events.get('fetch')({
    request: { url: 'https://example.test' + path, method: 'GET', mode: 'navigate' },
    respondWith: (promise) => (pending = promise),
  });
  return pending;
}

describe('offline navigation', () => {
  it.each(['/', '/DevKit/'])(
    'caches the canonical shell for %s, not redirected index.html',
    async (base) => {
      const worker = await fixture(base);
      await install(worker);
      expect(worker.manifest.version).toMatch(/^v2-/);
      expect(worker.cache.addAll).toHaveBeenCalledWith([
        base,
        base + 'favicon.svg',
        base + 'offline-manifest.json',
      ]);
      expect(await navigate(worker, base + 'tools/json-formatter/')).toBe(worker.root);
      expect(worker.cache.match).toHaveBeenCalledWith(base, { ignoreVary: true });
      expect(worker.fetch).not.toHaveBeenCalled();
    }
  );

  it('replaces the redirected response before returning it to a navigation', async () => {
    const worker = await fixture('/');
    const redirected = new globalThis.Response('<h1>DevKit</h1>', {
      headers: { 'Content-Type': 'text/html' },
    });
    Object.defineProperty(redirected, 'redirected', { value: true });
    worker.cache.match.mockResolvedValueOnce(redirected);
    const response = await navigate(worker, '/');
    expect(response.redirected).toBe(false);
    expect(response.headers.get('Content-Type')).toBe('text/html');
    expect(await response.text()).toContain('DevKit');
  });

  it('activates automatically only when migrating a legacy redirected cache', async () => {
    const legacy = await fixture('/', ['legacy']);
    await install(legacy);
    expect(legacy.self.skipWaiting).toHaveBeenCalledOnce();
    const normal = await fixture('/', ['legacy', 'v2-existing']);
    await install(normal);
    expect(normal.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('does not turn a failed cache write into a failed online navigation', async () => {
    const worker = await fixture('/');
    worker.cache.match.mockResolvedValueOnce(undefined);
    worker.cache.put.mockRejectedValueOnce(new Error('quota'));
    expect(await navigate(worker, '/tools/json-formatter/')).toBe(worker.root);
    expect(worker.fetch).toHaveBeenCalledWith('/');
  });
});
