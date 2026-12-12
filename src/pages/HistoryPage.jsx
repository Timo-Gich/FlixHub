import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import ConfirmDialog from '../components/ConfirmDialog';
import SyncNudge from '../components/SyncNudge';
import { latestHistoryByTitle, MAX_HISTORY } from '../services/libraryService';
import { useLibrary } from '../hooks/useLibrary.jsx';
import { getPosterUrl, formatYear } from '../services/tmdbService';
import PosterImage from '../components/PosterImage';

// Swipe-to-remove tuning.
const MAX_REVEAL = 96; // px the row slides left to reveal the action.
const SWIPE_THRESHOLD = 72; // px past which a swipe removes the item.

function dayLabel(ts) {
  const t = new Date(ts);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  const diff = Math.round((startToday - start) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return t.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function timeLabel(ts) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * A single history row. On touch/mobile it supports swipe-left to remove;
 * desktop always shows an explicit ✕ button.
 */
function HistoryRow({ entry, onRemove }) {
  const movie = entry.movie;
  const poster = getPosterUrl(movie.poster_path);
  const posterThumbnail = movie.poster_path ? getPosterUrl(movie.poster_path, 92) : null;
  const year = formatYear(movie.release_date ?? movie.first_air_date);
  // Route to the matching detail page: TV shows to /tv/:id, movies to /movie/:id.
  const isTv = entry.type === 'tv' || movie.media_type === 'tv';
  const watchHref = isTv ? `/tv/${movie.id}` : `/movie/${movie.id}`;
  const episodeLabel = isTv && entry.season != null && entry.episode != null
    ? `S${entry.season} E${entry.episode}`
    : null;
  const [tx, setTx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef(null);
  const axisRef = useRef(null);

  const onStart = (x, y) => {
    startRef.current = { x, y };
    axisRef.current = null;
    setDragging(true);
  };

  const onMove = (x, y) => {
    if (!startRef.current) return;
    const dx = x - startRef.current.x;
    const dy = y - startRef.current.y;
    if (axisRef.current === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      axisRef.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }
    // Vertical gesture → let the page scroll; horizontal → slide the row.
    if (axisRef.current === 'y') return;
    setTx(Math.min(0, Math.max(-MAX_REVEAL, dx)));
  };

  const onEnd = () => {
    startRef.current = null;
    axisRef.current = null;
    setDragging(false);
    if (tx < -SWIPE_THRESHOLD) {
      onRemove(entry.movie.id);
    } else {
      setTx(0);
    }
  };

  return (
    <li className="relative overflow-hidden">
      {/* Revealed action behind the row */}
      <button
        type="button"
        onClick={() => onRemove(entry.movie.id)}
        aria-label={`Remove ${movie.title}`}
        className="absolute inset-y-0 right-0 flex w-24 items-center justify-center
                   bg-brand text-sm font-bold text-white"
      >
        Remove
      </button>

      {/* Foreground row — the whole row links to the title (keeps swipe-to-remove) */}
      <Link
        to={watchHref}
        aria-label={`Watch ${movie.title}`}
        onTouchStart={(e) => e.touches.length && onStart(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchMove={(e) => e.touches.length && onMove(e.touches[0].clientX, e.touches[0].clientY)}
        onTouchEnd={onEnd}
        onTouchCancel={() => {
          setTx(0);
          setDragging(false);
          startRef.current = null;
          axisRef.current = null;
        }}
        onPointerDown={(e) => e.pointerType === 'touch' && onStart(e.clientX, e.clientY)}
        onPointerMove={(e) => e.pointerType === 'touch' && onMove(e.clientX, e.clientY)}
        onPointerUp={(e) => e.pointerType === 'touch' && onEnd()}
        className="relative flex w-full items-center gap-3 rounded-md border border-ink-border
                   bg-ink-soft px-3 py-3 ring-brand transition hover:ring-brand/60 focus-visible:ring-2
                   focus-visible:ring-brand [touch-action:pan-y]"
        style={{ transform: `translateX(${tx}px)`, transition: dragging ? 'none' : 'transform 0.2s ease-out' }}
      >
        <span className="flex shrink-0 items-center rounded-md">
          <PosterImage
            src={poster}
            thumbnailSrc={posterThumbnail}
            alt=""
            className="h-16 aspect-[2/3] shrink-0 rounded-sm"
            fallback={<span className="text-sm font-black text-white/50">{movie.title?.[0]?.toUpperCase() || '?'}</span>}
          />
        </span>

        <span className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-1 text-sm font-semibold text-foreground">{movie.title}</span>
          <span className="mt-0.5 text-xs text-muted">
            {[episodeLabel, year, timeLabel(entry.watchedAt)].filter(Boolean).join(' · ')}
          </span>
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove(entry.movie.id);
          }}
          aria-label={`Remove ${movie.title}`}
          title="Remove"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full
                     bg-black/50 text-white/90 transition hover:bg-brand"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6l-12 12" />
          </svg>
        </button>
      </Link>
    </li>
  );
}

/**
 * /history — watch history grouped by day, with clear-all, remove-individual
 * (swipe on touch / ✕ on desktop), with a guest-only auto-cap.
 */
export default function HistoryPage() {
  const { history: items, removeHistory, clearAllHistory, syncing, isGuest } = useLibrary();
  const displayItems = latestHistoryByTitle(items);
  const [confirmClear, setConfirmClear] = useState(false);

  const removeById = (id) => {
    removeHistory(id);
  };

  const handleClear = () => setConfirmClear(true);

  const doClear = () => {
    clearAllHistory();
    setConfirmClear(false);
  };

  // Group by day label, preserving newest-first order. Rows with a missing
  // snapshot are skipped so one corrupt cloud row can't blank the page.
  const groups = [];
  const seen = new Set();
  for (const entry of displayItems) {
    const key = dayLabel(entry.watchedAt);
    if (!seen.has(key)) {
      seen.add(key);
      groups.push({ key, entries: [] });
    }
    groups[groups.length - 1].entries.push(entry);
  }

  return (
    <div className="min-h-screen bg-ink text-foreground">
      <Navbar />

      <main className="mx-auto w-full max-w-[1600px] px-4 pt-24 sm:px-8">
        <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="min-w-0 flex-1">
            <p className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.3em] text-brand-light">
              <span className="h-px w-6 bg-brand-light" aria-hidden="true" />
              Your viewing journey
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-4xl font-semibold uppercase leading-none tracking-[0.08em] text-white text-shadow-hero sm:text-5xl">
                Watch History
              </h1>
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-brand/30
                               bg-brand/10 px-3 py-1 text-sm font-bold tracking-wide text-brand-light
                               shadow-sm shadow-brand/10">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-none stroke-current" strokeWidth="2"
                     strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {displayItems.length} title{displayItems.length === 1 ? '' : 's'} watched{syncing ? ' · syncing…' : ''}
              </span>
            </div>
            <div className="mt-3 h-px w-24 bg-gradient-to-r from-brand via-brand-light/60 to-transparent" aria-hidden="true" />
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="rounded-md bg-ink-raised px-4 py-1.5 text-sm font-semibold text-white
                         ring-1 ring-ink-border transition hover:bg-brand"
            >
              Clear history
            </button>
          )}
        </div>

        <SyncNudge hasItems={displayItems.length > 0} />

        {isGuest && items.length >= MAX_HISTORY && (
          <p className="mt-1 text-xs text-muted">
            History is capped at the most recent {MAX_HISTORY}; the oldest entries are trimmed automatically.
          </p>
        )}

        {displayItems.length === 0 ? (
          <div className="mt-10 rounded-md border border-ink-border bg-ink-soft px-6 py-16 text-center">
            <p className="text-3xl font-black text-white">No watch history yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Movies and shows you watch will show up here, grouped by day.
            </p>
            <Link
              to="/"
              className="mt-6 inline-block rounded-md bg-brand px-6 py-2.5 text-sm font-bold
                         text-white transition hover:bg-brand-dark"
            >
              Start watching
            </Link>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {groups.map((group) => (
              <section key={group.key} aria-label={group.key}>
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted">{group.key}</h2>
                <ul className="space-y-2">
                  {group.entries.map((entry) => (
                    <HistoryRow
                      key={`${entry.type || entry.movie.media_type || 'movie'}-${entry.movie.id}-${entry.season ?? 0}-${entry.episode ?? 0}`}
                      entry={entry}
                      onRemove={removeById}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>

      <Footer />

      <ConfirmDialog
        open={confirmClear}
        title="Clear watch history?"
        message={
          displayItems.length > 0
            ? `This will permanently remove all ${displayItems.length} title${
                displayItems.length === 1 ? '' : 's'
              } from your history. This can't be undone.`
            : "This will permanently remove your entire watch history. This can't be undone."
        }
        confirmLabel="Clear history"
        cancelLabel="Cancel"
        danger
        onConfirm={doClear}
        onClose={() => setConfirmClear(false)}
      />
    </div>
  );
}
