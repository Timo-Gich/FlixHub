import { getPosterUrl, formatYear, isUnreleased } from '../services/tmdbService';
import BookmarkButton from './BookmarkButton';
import PosterImage from './PosterImage';

/**
 * Compact query-suggestion dropdown rendered as a floating card beneath the
 * navbar. Clicking a suggestion selects that title.
 * Props:
 *   - query       : current typed query (for the header label)
 *   - suggestions : array of TMDb movie objects
 *   - loading     : boolean
 *   - onSelect    : (movie) => void
 *   - onClose     : () => void
 */
export default function SearchSuggestions({ query, suggestions = [], loading, onSelect, onClose }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[64px] z-40 flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-[480px] overflow-hidden rounded-xl border
                      border-ink-border bg-ink/95 shadow-2xl backdrop-blur animate-[dropdown_0.2s_ease-out]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-ink-border px-3 py-2">
          <p className="text-xs uppercase tracking-wide text-muted">
            {loading ? `Searching “${query}”…` : `Suggestions for “${query}”`}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close suggestions"
            className="rounded p-1 text-muted transition hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor"
                 strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {loading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-ink-raised" />
            ))}
          </div>
        ) : suggestions.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted">No matching suggestions.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-ink-border/60 overflow-y-auto p-2">
            {suggestions.map((movie) => {
              const imdb = movie.source === 'imdb';
              const poster = imdb ? movie.poster : getPosterUrl(movie.poster_path);
              const thumbnail = !imdb && movie.poster_path ? getPosterUrl(movie.poster_path, 92) : null;
              const year = imdb
                ? movie.year ? String(movie.year) : null
                : formatYear(movie.release_date ?? movie.first_air_date);
              const title = movie.title || movie.name || 'Untitled';
              const comingSoon = !imdb && isUnreleased(movie.release_date ?? movie.first_air_date);
              const type = imdb
                ? movie.type === 'tv' ? 'TV Show' : 'Movie'
                : movie.media_type === 'tv' ? 'TV Show' : 'Movie';
              const key = imdb ? `imdb-${movie.imdbId}` : `${movie.media_type}-${movie.id}`;
              return (
                <li key={key} className="flex items-center gap-1 pr-1">
                  <button
                    type="button"
                    onClick={() => onSelect(movie)}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left
                               transition hover:bg-ink-raised"
                  >
                    <PosterImage
                      src={poster}
                      thumbnailSrc={thumbnail}
                      alt=""
                      className="h-11 aspect-[2/3] shrink-0 rounded-sm"
                      fallback={<span className="text-[10px] font-black text-white/50">{title[0]?.toUpperCase() || '?'}</span>}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="line-clamp-1 text-sm font-semibold text-foreground">{title}</span>
                      <span className="text-xs text-muted">
                        {type}
                        {imdb && <span className="rounded bg-amber-300/80 px-1 text-[9px] font-black text-black">IMDb</span>}
                        {year && ` · ${year}`}
                        {comingSoon && <span className="ml-1 rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] text-white/70">Coming soon</span>}
                      </span>
                    </span>
                  </button>
                  <BookmarkButton movie={movie} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}