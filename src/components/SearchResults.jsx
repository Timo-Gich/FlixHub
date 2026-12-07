import { getPosterUrl, formatRating, formatYear, isUnreleased } from '../services/tmdbService';
import BookmarkButton from './BookmarkButton';
import PosterImage from './PosterImage';

/**
 * A single search result row: small poster + title + year/rating. Clicking it
 * opens the movie's player.
 */
function ResultRow({ movie, onSelect }) {
  const imdb = movie.source === 'imdb';
  const poster = imdb ? movie.poster : getPosterUrl(movie.poster_path);
  const thumbnail = !imdb && movie.poster_path ? getPosterUrl(movie.poster_path, 92) : null;
  const year = imdb
    ? movie.year ? String(movie.year) : null
    : formatYear(movie.release_date ?? movie.first_air_date);
  const rating = imdb ? null : formatRating(movie.vote_average);
  const comingSoon = !imdb && isUnreleased(movie.release_date ?? movie.first_air_date);
  const title = movie.title || movie.name || 'Untitled';
  const type = imdb
    ? movie.type === 'tv' ? 'TV Show' : 'Movie'
    : movie.media_type === 'tv' ? 'TV Show' : 'Movie';

  return (
    <li className="flex items-stretch gap-1 pr-1">
      <button
        type="button"
        onClick={() => onSelect?.(movie)}
        className="group flex min-w-0 flex-1 gap-3 overflow-hidden rounded-md border border-ink-border
                   bg-ink-soft text-left transition hover:border-brand"
      >
        <PosterImage
          src={poster}
          thumbnailSrc={thumbnail}
          alt={`${title} poster`}
          className="h-20 aspect-[2/3] shrink-0 rounded-l-md"
          fallback={<span className="text-xs font-black text-white/50">{title[0]?.toUpperCase() || '?'}</span>}
        />
        <span className="flex min-w-0 flex-col justify-center pr-2">
          <span className="line-clamp-2 text-sm font-semibold text-foreground">{title}</span>
          {comingSoon && (
            <span className="mt-1 w-fit rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5
                             text-[9px] font-semibold uppercase tracking-wide text-white/70">
              Coming soon
            </span>
          )}
          <span className="mt-1 text-xs text-muted">
            {type}
            {year && `${year}`}
            {(year || rating) && ' · '}
            {rating && `★ ${rating}`}
          </span>
        </span>
      </button>
      <span className="flex shrink-0 items-center">
        <BookmarkButton movie={movie} />
      </span>
    </li>
  );
}

/**
 * Drop-down panel of live search results rendered as a floating card beneath
 * the navbar. Handles loading, error, empty and populated states. Props:
 *   - query   : the submitted search term (used for messages/labels)
 *   - results : array of TMDb movie objects
 *   - loading : boolean
 *   - error   : Error | null
 *   - onSelect: (movie) => void — fired when a result is clicked
 *   - onClose : called to dismiss the panel
 */
export default function SearchResults({ query, results = [], loading, error, onSelect, onClose }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[64px] z-40 flex justify-center px-4">
      <div className="pointer-events-auto w-full max-w-[720px] overflow-hidden rounded-xl border
                      border-ink-border bg-ink/95 shadow-2xl backdrop-blur animate-[dropdown_0.2s_ease-out]">
        {/* Header row */}
        <div className="flex items-center justify-between gap-4 border-b border-ink-border px-4 py-2.5">
          <p className="text-sm font-semibold text-white">
            {loading
              ? 'Searching…'
              : error
                ? 'Search problem'
                : results.length > 0
                  ? `Results for “${query}”`
                  : `No results for “${query}”`}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search results"
            className="rounded p-1 text-muted transition hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor"
                 strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {loading && (
          <div className="grid max-h-96 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-md bg-ink-raised" />
            ))}
          </div>
        )}

        {error && <p className="px-4 py-4 text-sm text-muted">{error.message}</p>}

        {!loading && !error && results.length === 0 && (
          <p className="px-4 py-4 text-sm text-muted">
            We couldn’t find anything for “{query}”. Try a different title.
          </p>
        )}

        {!loading && !error && results.length > 0 && (
          <ul className="grid max-h-96 grid-cols-1 gap-3 overflow-y-auto p-4 sm:grid-cols-2">
            {results.map((movie) => {
              const key = movie.source === 'imdb'
                ? `imdb-${movie.imdbId}`
                : `${movie.media_type}-${movie.id}`;
              return <ResultRow key={key} movie={movie} onSelect={onSelect} />;
            })}
          </ul>
        )}
      </div>
    </div>
  );
}