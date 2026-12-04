import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import MovieCard from '../components/MovieCard';
import SectionHeading from '../components/SectionHeading';
import TrailerModal from '../components/TrailerModal';
import { useAuth } from '../context/AuthContext';
import { useLibrary } from '../hooks/useLibrary.jsx';
import { useMovieData } from '../hooks/useMovieData';
import {
  getDiscoverDayKey,
  persistCloudDailyFeatured,
  persistDailyFeatured,
  readCloudDailyFeatured,
  readDailyFeatured,
  selectDailyFeatured,
} from '../services/discoverFeaturedService';
import { isAuthError } from '../services/authService';
import {
  fetchGenreArtwork,
  GENRE_ARTWORK_WEEK_MS,
  getGenreArtworkWeek,
} from '../services/genreArtworkService';
import {
  discoverTitles,
  fetchGenres,
  fetchMovieDetails,
  fetchTVDetails,
  formatRating,
  formatYear,
  getBackdropUrl,
  getTrailerKey,
} from '../services/tmdbService';
import { getGenreArtwork, slugifyGenre } from '../data/genreVisuals';

const SURPRISE_STORAGE_KEY = 'flixhub.discoverSurprise';

function readSavedSurprise() {
  const raw = localStorage.getItem(SURPRISE_STORAGE_KEY);
  if (!raw) return null;

  try {
    const saved = JSON.parse(raw);
    if (
      saved
      && (saved.media_type === 'movie' || saved.media_type === 'tv')
      && saved.id != null
    ) {
      return saved;
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }

  localStorage.removeItem(SURPRISE_STORAGE_KEY);
  return null;
}

const withMediaType = (items, mediaType) =>
  (items ?? []).map((item) => ({ ...item, media_type: mediaType }));

async function fetchLowkeyTitles() {
  const [movies, shows] = await Promise.all(
    ['movie', 'tv'].map((type) =>
      discoverTitles(type, {
        'vote_average.gte': '7',
        'vote_count.gte': '150',
        'popularity.lte': '35',
        sort_by: 'popularity.asc',
      }),
    ),
  );
  return [
    ...withMediaType(movies.results, 'movie'),
    ...withMediaType(shows.results, 'tv'),
  ].filter((item) =>
    (item.vote_average ?? 0) >= 7
    && (item.vote_count ?? 0) >= 150
    && (item.popularity ?? Infinity) <= 35);
}

function FeaturePanel({
  movie,
  source,
  personalizedUnavailable,
  loading,
  error,
  reload,
  genres,
}) {
  const [trailerId, setTrailerId] = useState(null);
  const [trailerLoading, setTrailerLoading] = useState(false);
  const [trailerError, setTrailerError] = useState('');
  const [trailerOpen, setTrailerOpen] = useState(false);

  useEffect(() => {
    setTrailerId(null);
    setTrailerError('');
    setTrailerOpen(false);
  }, [movie?.id, movie?.media_type]);

  const loadTrailer = async () => {
    if (trailerId) {
      setTrailerOpen(true);
      return;
    }
    setTrailerLoading(true);
    setTrailerError('');
    try {
      const details = movie.media_type === 'tv'
        ? await fetchTVDetails(movie.id)
        : await fetchMovieDetails(movie.id);
      const key = getTrailerKey(details.videos?.results);
      if (!key) {
        setTrailerError('No trailer is available for this title.');
        return;
      }
      setTrailerId(key);
      setTrailerOpen(true);
    } catch (requestError) {
      setTrailerError(requestError.message);
    } finally {
      setTrailerLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="mb-10 h-[350px] animate-pulse rounded-2xl bg-ink-raised sm:h-[390px]" aria-label="Loading featured title" />
    );
  }

  if (error || !movie) {
    return (
      <div className="mb-10 flex min-h-64 items-center justify-center rounded-2xl border border-ink-border bg-ink-soft px-6 text-center">
        <div>
          <p className="text-sm text-muted">{error?.message ?? 'No featured title is available right now.'}</p>
          {error && (
            <button type="button" onClick={reload} className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-bold text-white">
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  const title = movie.title || movie.name || 'Featured title';
  const backdrop = getBackdropUrl(movie.backdrop_path, 1280);
  const detailPath = movie.media_type === 'tv' ? `/tv/${movie.id}` : `/movie/${movie.id}`;
  const year = formatYear(movie.release_date ?? movie.first_air_date);
  const rating = formatRating(movie.vote_average);
  const genreLabels = (movie.genre_ids ?? [])
    .map((id) => genres?.[movie.media_type]?.find((genre) => genre.id === id)?.name)
    .filter(Boolean)
    .slice(0, 3);

  return (
    <>
      <section
        aria-label="Featured title"
        className="relative mb-10 min-h-[350px] overflow-hidden rounded-2xl border border-white/5 bg-ink-soft sm:min-h-[390px]"
      >
        {backdrop && (
          <img
            src={backdrop}
            alt=""
            loading="eager"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/10" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/10" />
        <div className="relative flex min-h-[350px] max-w-2xl flex-col justify-end px-5 py-7 sm:min-h-[390px] sm:px-10 sm:py-10">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-brand-light">
            {source === 'personalized' ? 'Picked for you' : "Today's pick"}
            {personalizedUnavailable && source !== 'personalized' && (
              <span className="ml-2 text-white/60">Personal picks unavailable</span>
            )}
          </p>
          <h2 className="font-display text-3xl font-semibold leading-tight text-white text-shadow-hero sm:text-5xl">
            {title}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85">
            {year && <span>{year}</span>}
            {rating && <span>★ {rating}</span>}
            {genreLabels.map((genre) => <span key={genre}>{genre}</span>)}
          </div>
          {movie.overview && (
            <p className="mt-4 line-clamp-3 max-w-xl text-sm leading-6 text-white/80 sm:text-base">
              {movie.overview}
            </p>
          )}
          {trailerError && <p role="status" className="mt-3 text-sm text-red-200">{trailerError}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={loadTrailer}
              disabled={trailerLoading}
              className="rounded-md bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark
                         disabled:cursor-wait disabled:opacity-70"
            >
              {trailerLoading ? 'Loading trailer…' : '▶ Watch trailer'}
            </button>
            <Link
              to={detailPath}
              className="rounded-md border border-white/35 bg-black/30 px-5 py-3 text-sm font-bold text-white
                         transition hover:border-white hover:bg-white/10"
            >
              View details
            </Link>
          </div>
        </div>
      </section>

      {trailerOpen && trailerId && (
        <TrailerModal videoKey={trailerId} title={title} onClose={() => setTrailerOpen(false)} />
      )}
    </>
  );
}

function GenreCard({ genre, mediaType, index, to, artworkWeek }) {
  const cardRef = useRef(null);
  const [nearViewport, setNearViewport] = useState(false);
  const { data: selectedArtwork, error: artworkError } = useMovieData(
    () => (nearViewport
      ? fetchGenreArtwork(mediaType, genre.id, artworkWeek)
      : Promise.resolve(null)),
    [nearViewport, mediaType, genre.id, artworkWeek],
  );
  const artwork = selectedArtwork ?? getGenreArtwork(genre, index, mediaType);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return undefined;
    if (typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: '500px' });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (artworkError) {
      console.error(`Unable to load artwork for the ${genre.name} genre.`, artworkError);
    }
  }, [artworkError, genre.name]);

  return (
    <Link
      ref={cardRef}
      to={to}
      className="group relative isolate aspect-[4/3] overflow-hidden rounded-xl border border-white/10 bg-ink-raised
                 transition duration-300 hover:border-brand/70 focus-visible:outline-none
                 focus-visible:ring-2 focus-visible:ring-brand sm:aspect-[5/4]"
      aria-label={`Browse ${genre.name}`}
    >
      <img
        src={artwork}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-110"
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-black/5 transition-colors duration-300 group-hover:from-black/90" />
      <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 sm:p-4">
        <span className="min-w-0">
          <span className="block font-display text-lg font-semibold leading-tight text-white text-shadow-hero sm:text-xl">
            {genre.name}
          </span>
          <span className="mt-1 block text-[10px] font-bold uppercase tracking-[0.16em] text-white/65 sm:text-[11px]">
            Explore collection
          </span>
        </span>
        <span
          className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/40
                     text-white transition duration-300 group-hover:border-brand group-hover:bg-brand"
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </span>
      </span>
    </Link>
  );
}

export default function DiscoverPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { loading: authLoading, user, invalidateSession } = useAuth();
  const { history, watchLater, syncing } = useLibrary();
  const featuredScope = user?.id ?? 'guest';
  const [dayKey, setDayKey] = useState(getDiscoverDayKey);
  const [artworkWeek, setArtworkWeek] = useState(getGenreArtworkWeek);
  const [featuredState, setFeaturedState] = useState(() => {
    const selection = readDailyFeatured(dayKey, featuredScope);
    return { selection, loading: !selection, error: null, scope: featuredScope, day: dayKey };
  });
  const [featuredRetry, setFeaturedRetry] = useState(0);
  const [surprise, setSurprise] = useState(readSavedSurprise);
  const [surpriseLoading, setSurpriseLoading] = useState(false);
  const [surpriseError, setSurpriseError] = useState('');
  const surpriseCandidatesRef = useRef(null);
  const recentSurpriseIds = useRef([]);
  const historyKey = useMemo(
    () => history.map((entry) => `${entry.type ?? entry.movie?.media_type ?? ''}:${entry.movie?.id ?? ''}`).join(','),
    [history],
  );
  const watchLaterKey = useMemo(
    () => watchLater.map((entry) => `${entry.movie?.media_type ?? ''}:${entry.movie?.id ?? ''}`).join(','),
    [watchLater],
  );

  const {
    data: genreData,
    loading: genresLoading,
    error: genresError,
    reload: reloadGenres,
  } = useMovieData(async () => {
    const [movies, shows] = await Promise.all([fetchGenres('movie'), fetchGenres('tv')]);
    return { movie: movies.genres ?? [], tv: shows.genres ?? [] };
  }, [], { cacheKey: 'flixhub.discover.genres' });
  const preferredMediaType = searchParams.get('type') === 'tv' ? 'tv' : 'movie';
  const genreCards = useMemo(() => {
    if (!genreData) return [];
    const genresBySlug = new Map();
    const preferredGenres = genreData[preferredMediaType] ?? [];
    const otherMediaType = preferredMediaType === 'tv' ? 'movie' : 'tv';
    const otherGenres = genreData[otherMediaType] ?? [];

    const addGenres = (items, mediaType) => items.forEach((genre) => {
      const slug = slugifyGenre(genre.name);
      if (!genresBySlug.has(slug)) genresBySlug.set(slug, { genre, mediaType });
    });
    addGenres(preferredGenres, preferredMediaType);
    addGenres(otherGenres, otherMediaType);

    return [...genresBySlug.values()].sort((first, second) =>
      first.genre.name.localeCompare(second.genre.name));
  }, [genreData, preferredMediaType]);

  useEffect(() => {
    const now = new Date();
    const nextDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const timer = setTimeout(() => setDayKey(getDiscoverDayKey()), nextDay.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [dayKey]);

  useEffect(() => {
    const nextWeek = (artworkWeek + 1) * GENRE_ARTWORK_WEEK_MS;
    const timer = setTimeout(
      () => setArtworkWeek(getGenreArtworkWeek()),
      Math.max(0, nextWeek - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [artworkWeek]);

  useEffect(() => {
    if (authLoading || syncing) {
      setFeaturedState({
        selection: null,
        loading: true,
        error: null,
        scope: featuredScope,
        day: dayKey,
      });
      return undefined;
    }

    let active = true;
    setFeaturedState({
      selection: null,
      loading: true,
      error: null,
      scope: featuredScope,
      day: dayKey,
    });
    const loadFeatured = async () => {
      try {
        let selection;
        if (featuredScope === 'guest') {
          selection = readDailyFeatured(dayKey, featuredScope);
        } else {
          try {
            selection = await readCloudDailyFeatured(featuredScope, dayKey);
          } catch (error) {
            if (isAuthError(error)) {
              await invalidateSession(featuredScope);
              return;
            }
            throw error;
          }
        }
        if (!active) return;
        if (!selection) {
          selection = await selectDailyFeatured({ dayKey, history, watchLater, scopeKey: featuredScope });
          if (featuredScope !== 'guest') {
            try {
              selection = await persistCloudDailyFeatured(featuredScope, selection);
            } catch (error) {
              if (isAuthError(error)) {
                await invalidateSession(featuredScope);
                return;
              }
              throw error;
            }
          }
        }
        if (!active) return;
        const persisted = persistDailyFeatured(selection, featuredScope);
        setFeaturedState({
          selection: persisted,
          loading: false,
          error: null,
          scope: featuredScope,
          day: dayKey,
        });
      } catch (error) {
        if (active) {
          setFeaturedState({
            selection: null,
            loading: false,
            error,
            scope: featuredScope,
            day: dayKey,
          });
        }
      }
    };
    loadFeatured();

    return () => {
      active = false;
    };
  }, [authLoading, dayKey, featuredRetry, featuredScope, historyKey, invalidateSession, syncing, watchLaterKey]);

  const activeFeatured = featuredState.scope === featuredScope
    && featuredState.selection?.day === dayKey
    && !authLoading
    ? featuredState.selection
    : null;
  const featuredError = featuredState.scope === featuredScope && featuredState.day === dayKey
    ? featuredState.error
    : null;
  const featuredLoading = authLoading
    || featuredState.scope !== featuredScope
    || featuredState.loading
    || (!activeFeatured && !featuredError);
  const retryFeatured = () => setFeaturedRetry((attempt) => attempt + 1);
  const genreLink = ({ genre, mediaType }) => {
    const params = new URLSearchParams(searchParams);
    params.delete('type');
    const query = params.toString();
    return `/discover/genre/${mediaType}/${slugifyGenre(genre.name)}${query ? `?${query}` : ''}`;
  };

  const chooseSurprise = async () => {
    if (surpriseLoading) return;
    setSurpriseLoading(true);
    setSurpriseError('');
    try {
      if (!surpriseCandidatesRef.current?.length) {
        surpriseCandidatesRef.current = await fetchLowkeyTitles();
      }
      const featuredMovie = featuredState.selection?.movie;
      const featuredKey = featuredMovie
        ? `${featuredMovie.media_type}-${featuredMovie.id}`
        : null;
      const candidates = surpriseCandidatesRef.current.filter(
        (item) => `${item.media_type}-${item.id}` !== featuredKey,
      );
      const available = candidates.filter(
        (item) => !recentSurpriseIds.current.includes(`${item.media_type}-${item.id}`),
      );
      if (available.length === 0) {
        setSurpriseError('No under-the-radar picks are available right now. Try again shortly.');
        return;
      }
      const pick = available[Math.floor(Math.random() * available.length)];
      const pickId = `${pick.media_type}-${pick.id}`;
      recentSurpriseIds.current = [
        pickId,
        ...recentSurpriseIds.current,
      ].slice(0, Math.min(5, candidates.length - 1));
      setSurprise(pick);
      localStorage.setItem(SURPRISE_STORAGE_KEY, JSON.stringify(pick));
    } catch (requestError) {
      setSurpriseError(requestError.message);
    } finally {
      setSurpriseLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-28 sm:px-8">
        <header className="mb-7 max-w-3xl">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.22em] text-brand-light">
            Find your next favorite
          </p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl">
            Discover
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted sm:text-base">
            Explore stories worth watching.
          </p>
        </header>

        <FeaturePanel
          movie={activeFeatured?.movie}
          source={activeFeatured?.source}
          personalizedUnavailable={activeFeatured?.personalizedUnavailable}
          loading={featuredLoading}
          error={featuredError}
          reload={retryFeatured}
          genres={genreData}
        />

        <section className="mb-10 rounded-2xl border border-ink-border bg-ink-soft p-5 sm:p-7" aria-labelledby="next-watch-heading">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-light">Your next watch</p>
              <SectionHeading as="h2" className="text-xl md:text-2xl" id="next-watch-heading">
                Find a hidden gem
              </SectionHeading>
              <p className="mt-2 text-sm text-muted">Find a well-rated movie or show with a smaller audience.</p>
            </div>
            <button
              type="button"
              onClick={chooseSurprise}
              disabled={surpriseLoading}
              className="rounded-full bg-brand px-5 py-3 text-sm font-bold text-white transition
                         hover:bg-brand-dark active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
            >
              {surpriseLoading ? 'Finding a hidden pick…' : 'Surprise me'}
            </button>
          </div>
          {surpriseError && (
            <p role="status" className="mt-3 text-sm text-red-200">{surpriseError}</p>
          )}
          {surprise && (
            <div className="mt-6 flex flex-col gap-4 rounded-xl border border-white/10 bg-black/25 p-4 sm:flex-row sm:items-center">
              <div className="w-24 shrink-0 sm:w-28">
                <MovieCard movie={surprise} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-light">A surprise pick</p>
                <h3 className="mt-2 text-xl font-bold text-white">{surprise.title || surprise.name}</h3>
                <p className="mt-2 text-sm text-muted">
                  {formatRating(surprise.vote_average) ? `★ ${formatRating(surprise.vote_average)} · ` : ''}
                  {formatYear(surprise.release_date ?? surprise.first_air_date) || 'A hidden pick'}
                </p>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-foreground/80">
                  {surprise.overview || 'Open the title to explore more details.'}
                </p>
                <Link
                  to={surprise.media_type === 'tv' ? `/tv/${surprise.id}` : `/movie/${surprise.id}`}
                  state={{ from: `${location.pathname}${location.search}${location.hash}` }}
                  className="mt-4 inline-flex rounded-md border border-ink-border px-4 py-2 text-sm font-semibold text-white
                             transition hover:border-brand hover:bg-brand"
                >
                  View details
                </Link>
              </div>
            </div>
          )}
        </section>

        <section id="discover-genres" className="mb-10 scroll-mt-24" aria-labelledby="genre-heading">
          <div className="mb-5">
            <SectionHeading as="h2" className="text-lg md:text-xl" id="genre-heading">
              Explore by genre
            </SectionHeading>
            <p className="mt-2 text-sm text-muted">Choose a movie or TV collection to start exploring.</p>
          </div>

          {genresLoading && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 10 }).map((_, index) => (
                <div key={index} className="aspect-[4/3] animate-pulse rounded-xl bg-ink-raised sm:aspect-[5/4]" />
              ))}
            </div>
          )}
          {genresError && (
            <div className="rounded-xl border border-brand/30 bg-brand/5 px-4 py-6 text-center">
              <p className="mb-2 text-sm text-muted">{genresError.message}</p>
              <button
                type="button"
                onClick={reloadGenres}
                className="rounded-md bg-brand px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Retry genres
              </button>
            </div>
          )}
          {!genresLoading && !genresError && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {genreCards.map((item, index) => (
                <GenreCard
                  key={`${item.mediaType}-${item.genre.id}`}
                  genre={item.genre}
                  mediaType={item.mediaType}
                  index={index}
                  artworkWeek={artworkWeek}
                  to={genreLink(item)}
                />
              ))}
            </div>
          )}
        </section>

      </main>
    </div>
  );
}
