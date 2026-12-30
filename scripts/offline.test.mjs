import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const generator = fileURLToPath(new URL('./offline.mjs', import.meta.url));
const shell = '<h1>DevKit B</h1>';
const oldShell = '<h1>DevKit A</h1>';

async function fixture(base, previous = []) {
  const dir = await mkdtemp(join(tmpdir(), 'devkit-offline-'));
  try {
    await mkdir(join(dir, 'dist'));
    await mkdir(join(dir, 'src/tools'), { recursive: true });
    await writeFile(join(dir, 'dist/index.html'), shell);
    await writeFile(join(dir, 'dist/favicon.svg'), '<svg/>');
    await writeFile(join(dir, 'src/tools/metadata.json'), '[{"slug":"json-formatter"}]');
    execFileSync(process.execPath, [generator], {
      cwd: dir,
      env: { ...process.env, VITE_BASE_PATH: base },
    });
    const manifestText = await readFile(join(dir, 'dist/offline-manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestText);
    const prefix = 'devkit-' + base.replace(/[^a-zA-Z0-9-]/g, '_') + '-';
    const shellKey = base + 'offline/' + manifest.version + '/shell.txt';
    const manifestKey = base + 'offline/' + manifest.version + '/manifest.json';
    const entries = new Map();
    const cache = {
      match: vi.fn(async (key) => entries.get(key)?.clone()),
      put: vi.fn(async (key, response) => entries.set(key, response.clone())),
    };
    const oldCache = {
      match: vi.fn(async (key) => (key === base + 'index.html' ? { redirected: true } : undefined)),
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
    const network = new Map([
      [base, oldShell],
      [shellKey, shell],
      [manifestKey, manifestText],
    ]);
    const fetch = vi.fn(async (key) =>
      network.has(key)
        ? new globalThis.Response(network.get(key))
        : new globalThis.Response('missing', { status: 404 })
    );
    runInNewContext(await readFile(join(dir, 'dist/sw.js'), 'utf8'), {
      URL,
      Headers: globalThis.Headers,
      Response: globalThis.Response,
      crypto: globalThis.crypto,
      Uint8Array,
      self,
      caches,
      fetch,
    });
    return { manifest, events, cache, self, fetch, network, entries, shellKey, manifestKey };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function install(worker) {
  let pending;
  worker.events.get('install')({ waitUntil: (promise) => (pending = promise) });
  await pending;
}

async function request(worker, path, mode = 'navigate') {
  let pending;
  worker.events.get('fetch')({
    request: { url: 'https://example.test' + path, method: 'GET', mode },
    respondWith: (promise) => (pending = promise),
  });
  return pending;
}

describe('offline generation', () => {
  it.each(['/', '/DevKit/'])(
    'pins the shell and manifest for %s during a split deployment',
    async (base) => {
      const worker = await fixture(base);
      expect(worker.manifest.version).toMatch(/^v3-/);
      expect(worker.manifest.files).toEqual([base + 'favicon.svg']);
      await install(worker);
      expect(worker.fetch).toHaveBeenCalledWith(worker.shellKey, { cache: 'reload' });
      expect(worker.fetch).toHaveBeenCalledWith(worker.manifestKey, { cache: 'reload' });
      expect(worker.fetch).not.toHaveBeenCalledWith(base, expect.anything());
      for (const path of [base, base + 'tools/json-formatter/']) {
        const response = await request(worker, path);
        expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
        expect(await response.text()).toBe(shell);
      }
      const manifest = await request(worker, base + 'offline-manifest.json', 'cors');
      expect(await manifest.json()).toEqual(worker.manifest);
    }
  );

  it.each(['shellKey', 'manifestKey'])(
    'rejects a cross-generation 200 response for %s',
    async (key) => {
      const worker = await fixture('/');
      worker.network.set(worker[key], oldShell);
      await expect(install(worker)).rejects.toThrow('Offline generation mismatch');
      expect(worker.entries.has(worker[key])).toBe(false);
    }
  );

  it('restores both verified entries after clearing the cache via Settings', async () => {
    const worker = await fixture('/');
    await install(worker);
    worker.entries.clear();
    worker.network.set('/', oldShell);
    const manifest = await request(worker, '/offline-manifest.json', 'cors');
    expect(await manifest.json()).toEqual(worker.manifest);
    expect(await (await request(worker, '/tools/json-formatter/')).text()).toBe(shell);
    expect(worker.entries.has('/')).toBe(false);
  });

  it('does not cache an online fallback when the addressed shell is missing', async () => {
    const worker = await fixture('/');
    worker.network.delete(worker.shellKey);
    expect(await (await request(worker, '/')).text()).toBe(oldShell);
    expect(worker.entries.size).toBe(0);
    worker.network.set(worker.shellKey, shell);
    expect(await (await request(worker, '/')).text()).toBe(shell);
  });

  it('activates automatically only when migrating a legacy redirected cache', async () => {
    const legacy = await fixture('/', ['legacy']);
    await install(legacy);
    expect(legacy.self.skipWaiting).toHaveBeenCalledOnce();
    for (const version of ['v2-existing', 'v3-existing']) {
      const normal = await fixture('/', ['legacy', version]);
      await install(normal);
      expect(normal.self.skipWaiting).not.toHaveBeenCalled();
    }
  });

  it('does not turn a failed cache write into a failed online navigation', async () => {
    const worker = await fixture('/');
    worker.cache.put.mockRejectedValueOnce(new Error('quota'));
    expect(await (await request(worker, '/tools/json-formatter/')).text()).toBe(shell);
  });

  it('does not claim offline readiness if the shell cannot be stored', async () => {
    const worker = await fixture('/');
    worker.cache.put.mockRejectedValueOnce(new Error('quota'));
    await expect(request(worker, '/offline-manifest.json', 'cors')).rejects.toThrow('quota');
  });
});
