import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Clock3,
  Grid3x3,
  LayoutGrid,
  Search,
  SearchX,
  Star,
  X,
  Zap,
} from 'lucide-react';
import Magnet from '@/components/Magnet';
import { SpotlightCard } from '@/components/SpotlightCard';
import { categoryIcons, toolIcon } from '@/components/icons';
import { categories, tools, getTool, type Tool } from '@/tools/registry';
import { sitePath } from '@/lib/urls';
import { shortcutModifier } from '@/lib/keyboard';
import type { AppContext } from './context';
import { searchTools, scopeLabel, type Scope } from './catalog';

type Props = AppContext & {
  scope: Scope;
  showScope: (scope: Scope) => void;
  recent: { id: string }[];
  setFavorites: Dispatch<SetStateAction<string[]>>;
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
  compact: boolean;
  onCompact: (value: boolean) => void;
};
const byId = (ids: string[]) => ids.map(getTool).filter((item): item is Tool => !!item);
const popular = byId(['json-formatter', 'base64', 'timestamp', 'regex', 'color', 'qr-code']);

function ToolTile({
  item,
  context,
  sortable = false,
}: {
  item: Tool;
  context: Props;
  sortable?: boolean;
}) {
  const { favorites, t, toggleFavorite, navigate, setFavorites } = context;
  const index = favorites.indexOf(item.id);
  const Icon = toolIcon(item.id, item.category);
  const title = t(item.titleKey);
  const favoriteLabel = t(index < 0 ? 'common.favorite' : 'common.unfavorite');
  const move = (id: string, to: number) =>
    setFavorites((old) => {
      const from = old.indexOf(id);
      if (from < 0 || to < 0 || to >= old.length || from === to) return old;
      const next = [...old];
      next.splice(from, 1);
      next.splice(to, 0, id);
      return next;
    });
  return (
    <div
      className="kit-entry min-w-0"
      data-family={item.category}
      draggable={sortable}
      onDragStart={(e) => {
        if (sortable) e.dataTransfer.setData('text/plain', item.id);
      }}
      onDragOver={(e) => {
        if (sortable) e.preventDefault();
      }}
      onDrop={(e) => {
        if (sortable) {
          e.preventDefault();
          move(e.dataTransfer.getData('text/plain'), index);
        }
      }}
    >
      <SpotlightCard className="group relative flex h-full flex-col rounded-panel border border-border bg-surface shadow-card">
        <a
          className="kit-link"
          href={sitePath('/tools/' + item.slug)}
          draggable={false}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
            e.preventDefault();
            navigate('/tools/' + item.slug);
          }}
        >
          <span className="kit-glyph">
            <Icon size={23} strokeWidth={1.9} />
          </span>
          <span className="min-w-0">
            <strong className="block text-[15px] leading-snug font-semibold text-pretty group-hover:text-accent">
              {title}
            </strong>
            <span className="kit-description mt-1.5 text-xs leading-relaxed text-secondary">
              {t(item.descriptionKey)}
            </span>
          </span>
        </a>
        <button
          type="button"
          className="kit-star absolute grid place-items-center rounded-lg text-secondary/60 hover:bg-muted hover:text-warning"
          title={favoriteLabel}
          aria-label={favoriteLabel + ' · ' + title}
          aria-pressed={index >= 0}
          onClick={() => toggleFavorite(item.id)}
        >
          <Star size={16} className={index >= 0 ? 'fill-warning text-warning' : ''} />
        </button>
        {sortable && (
          <div className="relative flex justify-end gap-1 px-2 pb-2">
            {([-1, 1] as const).map((step) => {
              const Arrow = step < 0 ? ArrowUp : ArrowDown;
              return (
                <button
                  key={step}
                  aria-label={t(step < 0 ? 'common.moveUp' : 'common.moveDown') + ' · ' + title}
                  disabled={index + step < 0 || index + step >= favorites.length}
                  onClick={() => move(item.id, index + step)}
                  className="rounded-md p-2 text-secondary hover:bg-muted"
                >
                  <Arrow size={14} />
                </button>
              );
            })}
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}
export function Dashboard(props: Props) {
  const { t, query, onQuery, onSearch, compact, onCompact, scope, showScope, favorites, recent } =
    props;
  const input = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const searching = !!query.trim();
  const home = scope === 'all' && !searching;

  const pinned = byId(favorites);
  const history = byId(recent.map((r) => r.id));
  const source =
    scope === 'favorites'
      ? pinned
      : scope === 'recent'
        ? history
        : scope === 'all'
          ? tools
          : tools.filter((tool) => tool.category === scope);
  const found = searching ? searchTools(source, query) : source;
  const label = t(scopeLabel(scope));
  const heading = home ? t('common.popular') : searching ? t('kit.results') : label;
  const BadgeIcon = home
    ? Zap
    : searching
      ? Search
      : scope === 'favorites'
        ? Star
        : scope === 'recent'
          ? Clock3
          : scope === 'all'
            ? LayoutGrid
            : categoryIcons[scope];
  const tiles = (items: Tool[], sortable = false) => (
    <div className="kit-grid">
      {items.map((item) => (
        <ToolTile key={item.id} item={item} context={props} sortable={sortable} />
      ))}
    </div>
  );
  // 共享一个观察器。新查询即时显示，避免每次输入都重复播放入场动画。
  useEffect(() => {
    if (
      !page.current ||
      searching ||
      !window.IntersectionObserver ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('kit-enter');
        observer.unobserve(entry.target);
      }
    });
    page.current.querySelectorAll('.kit-entry').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [scope, searching, compact]);
  return (
    <div className="kit-dashboard mx-auto max-w-350" ref={page} data-compact={compact}>
      <section className="kit-hero relative isolate overflow-hidden">
        <div className="kit-copy relative z-1">
          <h1 className="font-bold tracking-tight">
            {t('kit.title')}
            <span className="text-accent">.</span>
          </h1>
          <p className="mt-1.5 text-xs text-secondary md:mt-2 md:text-sm">
            {t('common.toolsCount')
              .replace('{tools}', String(tools.length))
              .replace('{categories}', String(categories.length))}
          </p>
          <div className="kit-search mt-6 flex items-center gap-3 rounded-xl border border-border bg-surface px-4 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10">
            <Search className="shrink-0 text-secondary" size={19} />
            <input
              type="search"
              ref={input}
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-secondary md:text-sm"
              value={query}
              aria-label={
                scope === 'all' ? t('kit.global') : t('kit.search').replace('{scope}', label)
              }
              placeholder={
                scope === 'all' ? t('kit.hint') : t('kit.search').replace('{scope}', label)
              }
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Escape') onQuery('');
                if (e.key === 'Enter' && searching && found.length)
                  props.navigate('/tools/' + found[0].slug);
              }}
            />
            {query ? (
              <button
                aria-label={t('common.clear')}
                onClick={() => {
                  onQuery('');
                  input.current?.focus();
                }}
              >
                <X size={17} />
              </button>
            ) : (
              <button aria-label={t('kit.command')} className="kit-shortcut" onClick={onSearch}>
                <kbd>{shortcutModifier()}</kbd>
                <kbd>K</kbd>
              </button>
            )}
          </div>
        </div>
        <div className="kit-art" aria-hidden="true">
          <Magnet
            padding={80}
            magnetStrength={14}
            tilt={7}
            maxOffset={13}
            scale={1.035}
            wrapperClassName="w-full"
          >
            <img src={sitePath('keycaps.webp')} alt="" width={900} height={455} draggable={false} />
          </Magnet>
        </div>
      </section>
      {home && history.length > 0 && (
        <div className="kit-recents flex items-center gap-2 overflow-x-auto pt-5 pb-1 text-xs whitespace-nowrap text-secondary">
          <button
            className="inline-flex items-center gap-2 py-2 font-medium hover:text-accent"
            onClick={() => showScope('recent')}
          >
            <Clock3 size={15} />
            {t('common.recent')}
            <ChevronRight size={13} />
          </button>
          {history.slice(0, 8).map((item) => (
            <button
              key={item.id}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 hover:border-accent hover:text-accent"
              onClick={() => props.navigate('/tools/' + item.slug)}
            >
              {t(item.titleKey)}
            </button>
          ))}
        </div>
      )}
      <div className="kit-heading">
        <h2 aria-live="polite">
          <BadgeIcon size={19} className="text-accent" />
          {heading}
          {!home && <small>{found.length}</small>}
        </h2>
        <div role="group" aria-label={t('kit.view')} className="kit-switch">
          {[false, true].map((mode) => {
            const Icon = mode ? Grid3x3 : LayoutGrid;
            const name = t(mode ? 'kit.launcher' : 'kit.cards');
            return (
              <button
                key={name}
                title={name}
                aria-label={name}
                aria-pressed={compact === mode}
                onClick={() => onCompact(mode)}
              >
                <Icon size={16} />
              </button>
            );
          })}
        </div>
      </div>
      <div key={scope + String(compact) + String(searching)}>
        {home ? (
          <>
            {tiles(popular)}
            {!!pinned.length && (
              <section>
                <div className="kit-heading">
                  <h2>
                    <Star size={18} className="text-warning" />
                    {t('common.favorites')}
                    <small>{pinned.length}</small>
                  </h2>
                </div>
                {tiles(pinned, true)}
              </section>
            )}
            {categories.map((category) => {
              const items = tools.filter((item) => item.category === category);
              const Icon = categoryIcons[category];
              return (
                <section key={category}>
                  <div className="kit-heading">
                    <h2>
                      <Icon size={19} className="text-accent" />
                      {t(scopeLabel(category))}
                      <small>{items.length}</small>
                    </h2>
                  </div>
                  {tiles(items)}
                </section>
              );
            })}
          </>
        ) : found.length ? (
          tiles(found, scope === 'favorites' && !searching)
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-panel border border-dashed border-border py-12 text-center text-secondary">
            <SearchX size={28} />
            <p>
              {t(
                searching
                  ? 'common.noResults'
                  : scope === 'favorites'
                    ? 'common.emptyFavorites'
                    : 'common.emptyRecent'
              )}
            </p>
            <button
              onClick={() => showScope('all')}
              className="rounded-lg bg-accent-subtle px-4 py-2 text-accent"
            >
              {t('kit.reset')}
            </button>
          </div>
        )}
      </div>
      {!home && found.length > 0 && (
        <button
          className="mt-5 rounded-lg bg-accent-subtle px-4 py-2 text-sm text-accent"
          onClick={() => showScope('all')}
        >
          {t('kit.reset')}
        </button>
      )}
      <footer className="mt-9 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-secondary">
        <span>DevKit · {t('common.version')}</span>
        <span>{t('common.localNote')}</span>
        <button
          className="flex items-center gap-2 py-2 hover:text-accent"
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
            })
          }
        >
          <ArrowUp size={15} />
          {t('kit.top')}
        </button>
      </footer>
    </div>
  );
}
