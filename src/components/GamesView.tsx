import { useEffect, useMemo, useState } from 'react';
import { Download, Play, Search, Trash2, Upload } from 'lucide-react';
import type { GameCategory, GameItem } from '../types';
import { GameArtwork } from './GameArtwork';
import { gameDownloadHref } from '../utils/staticCatalog';

interface GamesViewProps {
  games: GameItem[];
  loading: boolean;
  isOwner: boolean;
  onPlayGame: (game: GameItem) => void;
  onDeleteGame: (id: string) => void;
  onNavigateUpload: () => void;
}

type CategoryFilter = 'All' | 'Featured' | GameCategory;

const CATEGORIES: CategoryFilter[] = [
  'All',
  'Featured',
  'Action',
  'Arcade',
  'Puzzle',
  'Strategy',
  'Ports',
  'Flash',
  'Retro',
  'Custom',
];

const PAGE_SIZE = 36;

function GameCover({ game }: { game: GameItem }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (game.coverUrl && !imgFailed) {
    return (
      <img
        src={game.coverUrl}
        alt={`${game.title} cover art`}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover"
      />
    );
  }

  return <GameArtwork variant={game.artVariant} accent={game.accentColor} />;
}

export function GamesView({
  games,
  loading,
  isOwner,
  onPlayGame,
  onDeleteGame,
  onNavigateUpload,
}: GamesViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, category]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games.filter((g) => {
      const matchesCat =
        category === 'All'
          ? true
          : category === 'Featured'
          ? Boolean(g.featured)
          : g.category === category;
      const matchesQuery =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        (g.author ? g.author.toLowerCase().includes(q) : false) ||
        g.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [games, search, category]);

  const visibleGames = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  return (
    <section className="p-5 sm:p-6 w-full">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="max-w-2xl">
          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)', textWrap: 'balance' }}
          >
            Games Explorer
          </h1>
          <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            {games.length > 0
              ? `${games.length.toLocaleString()} HTML5 games ready — powered by gn-math/html with gn-math/covers art and offline classics${
                  isOwner ? ', plus custom .html uploads.' : '.'
                }`
              : 'Launch HTML5 games in windowed or fullscreen mode or download standalone .html files.'}
          </p>
        </div>

        {isOwner && (
          <button
            type="button"
            onClick={onNavigateUpload}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Upload HTML Game</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 rounded-lg max-w-full"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
          role="tablist"
          aria-label="Game categories"
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat)}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
          <label htmlFor="game-filter-input" className="sr-only">
            Filter games
          </label>
          <input
            id="game-filter-input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search 850+ games by title or author..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border outline-none transition-colors duration-150"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      </div>

      {/* Library Grid */}
      {loading ? (
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border overflow-hidden animate-pulse"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="aspect-video" style={{ backgroundColor: 'var(--bg-subtle)' }} />
              <div className="p-5 space-y-3">
                <div className="h-4 w-2/3 rounded" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                <div className="h-3 w-full rounded" style={{ backgroundColor: 'var(--bg-subtle)' }} />
                <div className="h-9 w-full rounded" style={{ backgroundColor: 'var(--bg-subtle)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="mt-8 rounded-xl border p-12 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            No matching games found
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Clear your filter or upload a standalone HTML5 game file to add it to this collection.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('All');
              }}
              className="px-4 py-2 text-sm font-medium rounded-lg border cursor-pointer"
              style={{
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              Reset Filters
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={onNavigateUpload}
                className="px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Upload Game
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6" data-testid="games-grid">
            {visibleGames.map((game) => {
              const sizeLabel =
                game.sizeBytes >= 1024 * 1024
                  ? `${(game.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                  : game.sizeBytes > 0
                  ? `${Math.max(1, Math.round(game.sizeBytes / 1024))} KB`
                  : '';
              const sourceLabel =
                game.source === 'builtin'
                  ? 'Built-in'
                  : game.source === 'gnmath'
                  ? 'gn-math'
                  : 'Uploaded';
              return (
                <article
                  key={game.id}
                  className="rounded-xl border overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-hairline)',
                  }}
                >
                  <div
                    className="aspect-video w-full overflow-hidden border-b"
                    style={{ borderColor: 'var(--border-hairline)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <GameCover game={game} />
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs tabular-nums truncate" style={{ color: 'var(--text-muted)' }}>
                        <span>{game.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sourceLabel}</span>
                        {sizeLabel ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{sizeLabel}</span>
                          </>
                        ) : game.featured ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span style={{ color: 'var(--accent)' }}>Featured</span>
                          </>
                        ) : null}
                      </div>

                      <h2 className="mt-1.5 text-lg font-semibold tracking-tight line-clamp-1" style={{ color: 'var(--text-primary)' }}>
                        {game.title}
                      </h2>

                      <p className="mt-1 text-sm line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                        {game.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => onPlayGame(game)}
                        aria-label={`Play ${game.title}`}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-colors duration-150"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Play</span>
                      </button>

                      <a
                        href={gameDownloadHref(game)}
                        download={`${game.slug}.html`}
                        aria-label={`Download ${game.title} as HTML`}
                        title="Download standalone .html"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors duration-150"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>HTML</span>
                      </a>

                      {isOwner && game.source === 'uploaded' && (
                        <button
                          type="button"
                          onClick={() => onDeleteGame(game.id)}
                          aria-label={`Delete ${game.title}`}
                          title="Delete uploaded game"
                          className="inline-flex items-center justify-center p-2 rounded-lg border cursor-pointer transition-colors duration-150"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-hairline)',
                            color: '#dc2626',
                          }}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {filtered.length > visibleGames.length && (
            <div className="mt-8 flex flex-col items-center gap-2">
              <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Showing {visibleGames.length} of {filtered.length} games
              </p>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="px-5 py-2.5 text-sm font-semibold rounded-lg border cursor-pointer transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                Load More Games
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
