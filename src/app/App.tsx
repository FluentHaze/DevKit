import { cachePrefix, readRoute, siteBase, sitePath } from '@/lib/urls';
import { Select } from '@/components/Select';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  History,
  ArrowRight,
  CodeXml,
  ChevronDown,
  Download,
  Home,
  Languages,
  Menu,
  Monitor,
  Moon,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { ToolBoundary } from '@/components/ToolBoundary';
import { tools, categories, getTool } from '@/tools/registry';
import { Button } from '@/components/ui';
import { categoryIcons, toolIcon } from '@/components/icons';
import { detectLocale, initialLanguage, translate, type LanguagePreference } from '@/i18n';
import { readPreference, savePreference, clearDrafts } from '@/lib/storage';
import { shortcutModifier } from '@/lib/keyboard';
import { Dashboard } from './Dashboard';
import { searchTools, scopeLabel, type Scope } from './catalog';
import type { AppContext } from './context';
import { workbenchIds } from '@/tools/workbench-config';
const ToolPage = lazy(() => import('@/tools/ToolPage'));
const WorkbenchPage = lazy(() => import('@/tools/WorkbenchPage'));
type Theme = 'light' | 'dark' | 'system';
type Recent = { id: string; time: number };
const isStringList = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= tools.length &&
  v.every((id) => typeof id === 'string' && !!getTool(id));
const isRecent = (v: unknown): v is Recent[] =>
  Array.isArray(v) &&
  v.length <= 20 &&
  v.every(
    (r) =>
      r &&
      typeof r === 'object' &&
      typeof r.id === 'string' &&
      !!getTool(r.id) &&
      typeof r.time === 'number'
  );
export default function App() {
  const modifier = shortcutModifier();
  const [path, setPath] = useState(readRoute);
  const [language, setLanguage] = useState<LanguagePreference>(initialLanguage);
  const locale = language === 'auto' ? detectLocale(navigator.languages) : language;
  const t = (key: string) => translate(locale, key);
  const [theme, setTheme] = useState<Theme>(() =>
    readPreference('theme', 'system', (v): v is Theme =>
      ['light', 'dark', 'system'].includes(String(v))
    )
  );
  const [favorites, setFavorites] = useState(() => readPreference('favorites', [], isStringList));
  const [recent, setRecent] = useState(() => {
    const saved = readPreference('recent', [], isRecent);
    const current = getTool(readRoute().slice(7));
    return current
      ? [{ id: current.id, time: Date.now() }, ...saved.filter((r) => r.id !== current.id)].slice(
          0,
          20
        )
      : saved;
  });
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!drawer) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setDrawer(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [drawer]);
  const [settings, setSettings] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [scope, setScope] = useState<Scope>('all');
  const [compact, setCompact] = useState(false);
  const [homeQuery, setHomeQuery] = useState('');
  const [cacheMessage, setCacheMessage] = useState('');
  const [caching, setCaching] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const searchDialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const tool = path.startsWith('/tools/') ? getTool(path.slice(7)) : undefined;
  const navigate = (next: string) => {
    history.pushState(null, '', sitePath(next));
    setPath(next);
    const current = getTool(next.slice(7));
    if (current)
      setRecent((old) =>
        [{ id: current.id, time: Date.now() }, ...old.filter((r) => r.id !== current.id)].slice(
          0,
          20
        )
      );
    setDrawer(false);
    setSearchOpen(false);
    window.scrollTo({ top: 0 });
  };
  const toggleFavorite = (id: string) =>
    setFavorites((old) => (old.includes(id) ? old.filter((item) => item !== id) : [...old, id]));
  const context: AppContext = { t, locale, favorites, toggleFavorite, navigate };
  useEffect(() => {
    const handler = () => {
      setPath(readRoute());
      setDrawer(false);
      const current = getTool(readRoute().slice(7));
      if (current)
        setRecent((old) =>
          [{ id: current.id, time: Date.now() }, ...old.filter((r) => r.id !== current.id)].slice(
            0,
            20
          )
        );
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    savePreference('language', language);
  }, [locale, language]);
  useEffect(() => {
    document.title = tool
      ? `${translate(locale, tool.titleKey)} · DevKit`
      : `DevKit · ${translate(locale, 'common.home')}`;
  }, [locale, tool]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      (document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme);
    apply();
    media.addEventListener('change', apply);
    savePreference('theme', theme);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => savePreference('favorites', favorites), [favorites]);
  useEffect(() => savePreference('recent', recent), [recent]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => {
    const dialog = searchDialog.current;
    if (!dialog) return;
    if (searchOpen) {
      previousFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      searchInput.current?.focus();
    } else {
      dialog.close();
      previousFocus.current?.focus();
    }
  }, [searchOpen]);
  useEffect(() => {
    if (settings) settingsDialog.current?.showModal();
    else settingsDialog.current?.close();
  }, [settings]);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker
      .register(sitePath('sw.js'), { scope: siteBase })
      .then((reg) => {
        registration.current = reg;
        if (reg.waiting) setUpdateReady(true);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller)
              setUpdateReady(true);
          });
        });
      })
      .catch(() => undefined);
  }, []);
  const showScope = (next: Scope) => {
    setScope(next);
    setHomeQuery('');
    setDrawer(false);
    if (path !== '/') navigate('/');
    else window.scrollTo({ top: 0 });
  };
  const results = searchTools(
    tools,
    query,
    (item) =>
      (favorites.includes(item.id) ? 20 : 0) + (recent.some((r) => r.id === item.id) ? 5 : 0)
  );
  const offline = async (clear = false) => {
    if (clear && !confirm(t('common.confirmClear'))) return;
    setCaching(true);
    setCacheMessage('');
    try {
      if (!('serviceWorker' in navigator) || !('caches' in window) || !import.meta.env.PROD)
        throw Error();
      if (clear) {
        for (const key of await caches.keys())
          if (key.startsWith(cachePrefix)) await caches.delete(key);
        setCacheMessage('common.cacheStatus');
      } else {
        await navigator.serviceWorker.ready;
        const controller = navigator.serviceWorker.controller;
        if (!controller) throw Error();
        const response = await fetch(sitePath('offline-manifest.json'));
        if (!response.ok) throw Error();
        const manifest: { version: string; files: string[] } = await response.json();
        const cache = await caches.open(`${cachePrefix}${manifest.version}`);
        await cache.addAll(manifest.files);
        if (navigator.serviceWorker.controller !== controller) throw Error();
        setCacheMessage('common.offlineReady');
      }
    } catch {
      setCacheMessage('common.offlineError');
    } finally {
      setCaching(false);
    }
  };
  return (
    <div className="min-h-screen">
      {drawer && (
        <button
          aria-label={t('common.close')}
          className="fixed inset-0 z-20 bg-black/30 desktop:hidden"
          onClick={() => setDrawer(false)}
        />
      )}
      <div className="fixed inset-y-0 start-0 z-10 hidden w-16 flex-col items-center gap-2 overflow-y-auto border-e border-border bg-surface py-5 md:flex desktop:hidden">
        <button
          aria-label={t('common.home')}
          onClick={() => showScope('all')}
          className="mb-3 rounded-lg bg-accent-solid p-2 text-on-accent"
        >
          <CodeXml size={22} strokeWidth={2.5} />
        </button>
        <button
          aria-label={t('common.search')}
          onClick={() => setSearchOpen(true)}
          className="rounded-lg p-2 text-secondary hover:bg-muted"
        >
          <Search size={19} />
        </button>
        {categories.map((category) => {
          const Icon = categoryIcons[category];
          return (
            <button
              key={category}
              aria-label={t(`categories.${category}`)}
              title={t(`categories.${category}`)}
              onClick={() => showScope(category)}
              aria-pressed={path === '/' && category === scope}
              className="rounded-lg p-2 text-secondary hover:bg-muted aria-pressed:bg-accent-subtle aria-pressed:text-accent"
            >
              <Icon size={19} />
            </button>
          );
        })}
        <button
          aria-label={t('common.settings')}
          onClick={() => setSettings(true)}
          className="mt-auto rounded-lg p-2 text-secondary"
        >
          <Settings2 size={19} />
        </button>
      </div>
      <aside
        className={`fixed inset-y-0 start-0 z-30 flex w-60 flex-col border-e border-border bg-surface/95 backdrop-blur-xl transition-transform desktop:visible desktop:translate-x-0 ${drawer ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}
      >
        <button
          onClick={() => showScope('all')}
          className="flex h-17 shrink-0 items-center gap-2.5 px-6 text-start"
        >
          <span className="kit-logo flex size-9 items-center justify-center rounded-xl bg-accent-solid text-on-accent">
            <CodeXml size={22} strokeWidth={2.5} />
          </span>
          <span className="text-[22px] font-bold tracking-tight">
            DevKit<span className="text-accent">.</span>
          </span>
        </button>
        {path === '/' ? (
          <nav
            aria-label={t('common.allTools')}
            className="kit-nav flex-1 overflow-y-auto px-3 pt-4 pb-5"
          >
            {(['all', 'favorites', 'recent'] as const).map((key) => {
              const Icon = key === 'all' ? LayoutDashboard : key === 'favorites' ? Star : History;
              return (
                <button key={key} onClick={() => showScope(key)} aria-pressed={scope === key}>
                  <Icon size={17} />
                  {t(key === 'all' ? 'common.home' : scopeLabel(key))}
                  {key !== 'all' && (
                    <small>{key === 'favorites' ? favorites.length : recent.length}</small>
                  )}
                </button>
              );
            })}
            <p className="mx-3 mt-4 mb-2 border-t border-border pt-4 text-xs font-medium text-secondary">
              {t('kit.categories')}
            </p>
            {categories.map((category) => {
              const Icon = categoryIcons[category];
              return (
                <button
                  key={category}
                  onClick={() => showScope(category)}
                  aria-pressed={scope === category}
                >
                  <Icon size={17} />
                  {t(scopeLabel(category))}
                  <small>{tools.filter((item) => item.category === category).length}</small>
                </button>
              );
            })}
          </nav>
        ) : (
          <>
            <div className="px-3 pb-4">
              <button
                onClick={() => setSearchOpen(true)}
                className="flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-background px-3 text-xs text-secondary"
              >
                <Search size={14} />
                <span>{t('common.search')}</span>
                <kbd className="ms-auto text-[10px] whitespace-nowrap">{modifier} K</kbd>
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={t('common.allTools')}>
              <button
                onClick={() => showScope('all')}
                className={`mb-5 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium ${path === '/' ? 'bg-accent-subtle text-accent' : 'text-secondary hover:bg-muted'}`}
              >
                <Home size={17} />
                {t('common.home')}
              </button>
              {favorites.length > 0 && (
                <div className="mb-5">
                  <p className="mb-1 px-3 text-[10px] font-semibold tracking-wider text-secondary">
                    {t('common.favorites')}
                  </p>
                  {favorites.map((id) => {
                    const item = getTool(id);
                    return item ? (
                      <button
                        key={id}
                        onClick={() => navigate(`/tools/${id}`)}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-1.5 text-start text-xs text-secondary hover:bg-muted"
                      >
                        <Star size={13} className="text-warning" />
                        {t(item.titleKey)}
                      </button>
                    ) : null;
                  })}
                </div>
              )}
              <p className="mb-2 px-3 text-[10px] font-semibold tracking-wider text-secondary">
                {t('common.allTools')}
              </p>
              {categories.map((category) => {
                const Icon = categoryIcons[category];
                return (
                  <details key={category} open={tool?.category === category} className="group mb-1">
                    <summary className="flex list-none items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-secondary hover:bg-muted">
                      <Icon size={16} />
                      <span className="flex-1">{t(`categories.${category}`)}</span>
                      <span className="text-[10px] opacity-65">
                        {tools.filter((item) => item.category === category).length}
                      </span>
                      <ChevronDown
                        size={12}
                        className="transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <div className="ms-5 border-s border-border py-1 ps-2">
                      {tools
                        .filter((item) => item.category === category)
                        .map((item) => (
                          <a
                            href={sitePath(`/tools/${item.slug}`)}
                            key={item.id}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                              e.preventDefault();
                              navigate(`/tools/${item.slug}`);
                            }}
                            className={`my-0.5 block rounded-lg px-3 py-1.5 text-xs ${tool?.id === item.id ? 'bg-accent-subtle font-medium text-accent' : 'text-secondary hover:bg-muted hover:text-primary'}`}
                          >
                            {t(item.titleKey)}
                          </a>
                        ))}
                    </div>
                  </details>
                );
              })}
            </nav>
          </>
        )}
        <div className="space-y-3 border-t border-border p-4">
          <button
            onClick={() => setSettings(true)}
            className="flex w-full items-center gap-2.5 px-2 text-xs text-secondary"
          >
            <Settings2 size={16} />
            {t('common.settings')}
          </button>
          <div className="flex items-center gap-2 rounded-lg bg-muted/70 px-3 py-2 text-[10px] text-secondary">
            <ShieldCheck size={13} className="text-success" />
            {t('common.local')}
          </div>
        </div>
      </aside>
      <div className="md:ms-16 desktop:ms-60">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-1 border-b border-border bg-surface/90 px-2 backdrop-blur-xl sm:gap-3 sm:px-4 md:px-6 xl:px-8">
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <button
              className="shrink-0 p-1 text-secondary desktop:hidden"
              aria-label={t('common.menu')}
              onClick={() => setDrawer(!drawer)}
            >
              <Menu size={20} />
            </button>
            <span className="hidden text-base font-bold min-[375px]:inline lg:hidden">
              DevKit<span className="text-accent">.</span>
            </span>
            <span className="hidden truncate text-[13px] text-secondary lg:inline">
              {t('common.home')}
              <span className="mx-2 text-border">/</span>
              <span className="text-primary">{tool ? t(tool.titleKey) : t(scopeLabel(scope))}</span>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-2">
            <button
              className="rounded-lg p-2 text-secondary hover:bg-muted"
              onClick={() => setSearchOpen(true)}
              aria-label={t('common.search')}
            >
              <Search size={17} />
            </button>
            <span className="me-2 hidden items-center gap-1.5 text-xs text-secondary md:flex">
              <span className="size-1.5 rounded-full bg-success ring-4 ring-success/10" />
              {t('common.privacy')}
            </span>
            <Select
              aria-label={t('common.language')}
              title={t('common.languageHint')}
              wrapperClassName="w-28 min-[360px]:w-32 shrink-0 min-[420px]:w-36 sm:w-56"
              className="h-9 text-xs font-medium"
              leading={
                <span
                  aria-hidden="true"
                  className="hidden shrink-0 items-center gap-1.5 text-secondary min-[420px]:flex"
                >
                  <Languages size={17} className="text-accent" />
                  <span className="hidden sm:inline">{t('common.language')}</span>
                </span>
              }
              displayValue={
                language === 'auto'
                  ? `${locale === 'zh-CN' ? '中文' : 'EN'} · ${t('common.autoShort')}`
                  : undefined
              }
              value={language}
              onValueChange={(value) => setLanguage(value as LanguagePreference)}
            >
              <option value="zh-CN">简体中文</option>
              <option value="en">English</option>
              <option value="auto">{t('common.followBrowser')}</option>
            </Select>
            <button
              className="rounded-lg p-2 text-secondary hover:bg-muted"
              aria-label={t('common.theme')}
              onClick={() =>
                setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light')
              }
            >
              {theme === 'dark' ? (
                <Moon size={16} />
              ) : theme === 'system' ? (
                <Monitor size={16} />
              ) : (
                <Sun size={16} />
              )}
            </button>
            <button
              className="rounded-lg p-2 text-secondary hover:bg-muted"
              aria-label={t('common.settings')}
              onClick={() => setSettings(true)}
            >
              <Settings2 size={16} />
            </button>
          </div>
        </header>
        {updateReady && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-accent-subtle px-6 py-3 text-xs">
            <span>{t('common.updateAvailable')}</span>
            <Button
              onClick={() => {
                if (!confirm(t('common.confirmUpdate'))) return;
                registration.current?.waiting?.postMessage({ type: 'SKIP_WAITING' });
                navigator.serviceWorker.addEventListener(
                  'controllerchange',
                  () => location.reload(),
                  { once: true }
                );
              }}
            >
              {t('common.updateNow')}
            </Button>
          </div>
        )}
        <main className="p-4 pb-12 md:p-6 xl:p-8">
          {tool ? (
            <ToolBoundary key={tool.id} t={t} onHome={() => navigate('/')}>
              <Suspense fallback={<p className="p-8 text-secondary">{t('common.running')}</p>}>
                {workbenchIds.has(tool.id) ? (
                  <WorkbenchPage key={tool.id} tool={tool} {...context} />
                ) : (
                  <ToolPage key={tool.id} tool={tool} {...context} />
                )}
              </Suspense>
            </ToolBoundary>
          ) : path !== '/' ? (
            <div className="mx-auto max-w-lg py-24 text-center">
              <h1 className="mb-4 text-2xl font-semibold">{t('common.notFound')}</h1>
              <Button primary onClick={() => showScope('all')}>
                {t('common.backHome')}
              </Button>
            </div>
          ) : (
            <Dashboard
              {...context}
              scope={scope}
              showScope={showScope}
              query={homeQuery}
              onQuery={setHomeQuery}
              onSearch={() => setSearchOpen(true)}
              compact={compact}
              onCompact={setCompact}
              recent={recent}
              setFavorites={setFavorites}
            />
          )}
        </main>
      </div>
      <dialog
        ref={searchDialog}
        onCancel={() => setSearchOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSearchOpen(false);
        }}
        className="fixed inset-0 m-auto max-h-[75vh] w-[calc(100%-32px)] max-w-150 overflow-hidden rounded-2xl border border-border bg-surface p-0 text-primary shadow-overlay"
        aria-label={t('common.search')}
      >
        <div className="flex items-center gap-3 border-b border-border px-5 py-4">
          <Search size={20} className="text-accent" />
          <input
            ref={searchInput}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelected((v) => {
                  const next = Math.max(0, Math.min(results.length - 1, v + 1));
                  document
                    .getElementById(`search-${results[next]?.id}`)
                    ?.scrollIntoView({ block: 'nearest' });
                  return next;
                });
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelected((v) => {
                  const next = Math.max(0, v - 1);
                  document
                    .getElementById(`search-${results[next]?.id}`)
                    ?.scrollIntoView({ block: 'nearest' });
                  return next;
                });
              }
              if (e.key === 'Enter' && results[selected])
                navigate(`/tools/${results[selected].slug}`);
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls="search-results"
            aria-activedescendant={results[selected] ? `search-${results[selected].id}` : undefined}
            className="min-w-0 flex-1 bg-transparent outline-none"
            placeholder={t('common.searchHint')}
          />
          <button
            aria-label={t('common.close')}
            onClick={() => setSearchOpen(false)}
            className="rounded border border-border px-1.5 py-0.5 text-[10px] text-secondary"
          >
            ESC
          </button>
        </div>
        <div id="search-results" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {results.map((item, index) => {
            const Icon = toolIcon(item.id, item.category);
            return (
              <button
                id={`search-${item.id}`}
                role="option"
                aria-selected={index === selected}
                key={item.id}
                onClick={() => navigate(`/tools/${item.slug}`)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-start ${index === selected ? 'bg-accent-subtle text-accent' : 'hover:bg-muted'}`}
              >
                <Icon size={19} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{t(item.titleKey)}</span>
                  <span className="block text-xs text-secondary">{t(item.descriptionKey)}</span>
                </span>
                <ArrowRight size={14} />
              </button>
            );
          })}
          {!results.length && (
            <p className="p-6 text-center text-sm text-secondary">{t('common.noResults')}</p>
          )}
        </div>
      </dialog>
      <dialog
        ref={settingsDialog}
        onCancel={() => setSettings(false)}
        className="fixed inset-0 m-auto max-h-[85vh] w-[calc(100%-32px)] max-w-xl overflow-auto rounded-2xl border border-border bg-surface p-6 text-primary shadow-overlay"
        aria-label={t('common.settings')}
      >
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('common.settings')}</h2>
          <button onClick={() => setSettings(false)} aria-label={t('common.close')}>
            <X size={20} />
          </button>
        </div>
        <div className="space-y-6">
          <label className="block text-sm">
            {t('common.theme')}
            <Select
              aria-label={t('common.theme')}
              wrapperClassName="mt-2"
              value={theme}
              onValueChange={(value) => setTheme(value as Theme)}
            >
              {(['light', 'dark', 'system'] as const).map((v) => (
                <option key={v} value={v}>
                  {t(`common.${v}`)}
                </option>
              ))}
            </Select>
          </label>
          <section>
            <h3 className="font-medium">{t('common.offline')}</h3>
            <p className="mt-2 text-xs text-secondary">{t('common.offlineNote')}</p>
            <p className="mt-1 text-xs text-secondary">{t('common.cacheStatus')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                disabled={caching}
                onClick={() => {
                  void offline();
                }}
              >
                <Download size={14} />
                {t(caching ? 'common.running' : 'common.offlineDownload')}
              </Button>
              <Button
                disabled={caching}
                onClick={() => {
                  void offline(true);
                }}
              >
                <Trash2 size={14} />
                {t('common.offlineClear')}
              </Button>
            </div>
            <p className="mt-2 text-xs text-secondary" role="status">
              {cacheMessage ? t(cacheMessage) : ''}
            </p>
          </section>
          <section className="space-y-3">
            <h3 className="font-medium">{t('common.localData')}</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  if (confirm(t('common.confirmDataClear'))) {
                    setFavorites([]);
                  }
                }}
              >
                {t('common.clearFavorites')}
              </Button>
              <Button
                onClick={() => {
                  if (confirm(t('common.confirmDataClear'))) {
                    setRecent([]);
                  }
                }}
              >
                {t('common.clearRecent')}
              </Button>
              <Button
                onClick={() => {
                  if (confirm(t('common.confirmDataClear'))) {
                    clearDrafts();
                  }
                }}
              >
                {t('common.clearDrafts')}
              </Button>
            </div>
          </section>
          <div className="rounded-lg bg-muted p-4 text-xs text-secondary">
            <ShieldCheck size={18} className="mb-2 text-success" />
            {t('common.localNote')}
          </div>
        </div>
      </dialog>
    </div>
  );
}
