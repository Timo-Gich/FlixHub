import { useEffect, useState } from 'react';
import { Link, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import DiscoverResults from '../components/DiscoverResults';
import Navbar from '../components/Navbar';
import SectionHeading from '../components/SectionHeading';
import { LANGUAGES, SORT_OPTIONS } from '../data/discoverFilters';
import { slugifyGenre } from '../data/genreVisuals';
import { useMovieData } from '../hooks/useMovieData';
import useAppBack from '../hooks/useAppBack';
import { fetchGenres } from '../services/tmdbService';

const GENRE_EQUIVALENTS = {
  movie: {
    action: 'action-and-adventure',
    adventure: 'action-and-adventure',
    fantasy: 'sci-fi-and-fantasy',
    'science-fiction': 'sci-fi-and-fantasy',
    war: 'war-and-politics',
  },
  tv: {
    'action-and-adventure': 'action',
    'sci-fi-and-fantasy': 'science-fiction',
    'war-and-politics': 'war',
    kids: 'family',
  },
};

const FILTER_KEYS = ['language', 'from', 'to', 'rating', 'sort'];

export default function GenrePage() {
  const { mediaType: routeMediaType, genreSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const goBack = useAppBack();
  const navigationType = useNavigationType();
  const [switchNotice, setSwitchNotice] = useState('');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const validMediaType = routeMediaType === 'movie' || routeMediaType === 'tv';
  const mediaType = validMediaType ? routeMediaType : 'movie';
  const {
    data: genreData,
    loading: genresLoading,
    error: genresError,
    reload: reloadGenres,
  } = useMovieData(async () => {
    const [movies, shows] = await Promise.all([fetchGenres('movie'), fetchGenres('tv')]);
    return { movie: movies.genres ?? [], tv: shows.genres ?? [] };
  }, [], { cacheKey: 'flixhub.discover.genres' });

  const genres = genreData?.[mediaType] ?? [];
  const genre = genres.find((item) => slugifyGenre(item.name) === genreSlug);
  const languageCode = searchParams.get('language') ?? '';
  const yearFrom = searchParams.get('from') ?? '';
  const yearTo = searchParams.get('to') ?? '';
  const minRating = searchParams.get('rating') ?? '';
  const sortBy = searchParams.get('sort') ?? 'popularity.desc';
  const yearRangeInvalid = Boolean(yearFrom && yearTo && Number(yearFrom) > Number(yearTo));

  useEffect(() => {
    const updateVisibility = () => setShowScrollTop(window.scrollY > 600);
    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    return () => window.removeEventListener('scroll', updateVisibility);
  }, []);

  const updateFilter = (key, value) => {
    const nextParams = new URLSearchParams(searchParams);
    if (value) nextParams.set(key, value);
    else nextParams.delete(key);
    setSearchParams(nextParams, { replace: true });
  };

  const clearFilters = () => {
    const nextParams = new URLSearchParams(searchParams);
    FILTER_KEYS.forEach((key) => nextParams.delete(key));
    setSearchParams(nextParams, { replace: true });
  };

  const discoverParams = new URLSearchParams(searchParams);
  if (mediaType === 'tv') discoverParams.set('type', 'tv');
  else discoverParams.delete('type');
  const discoverQuery = discoverParams.toString();
  const discoverPath = `/discover${discoverQuery ? `?${discoverQuery}` : ''}`;

  const switchMediaType = (nextMediaType) => {
    if (nextMediaType === mediaType || !genreData) return;
    const targetGenres = genreData[nextMediaType] ?? [];
    const targetSlug = GENRE_EQUIVALENTS[mediaType]?.[genreSlug] ?? genreSlug;
    const targetGenre = targetGenres.find((item) => slugifyGenre(item.name) === targetSlug);
    if (!targetGenre) {
      setSwitchNotice(`TMDb doesn’t provide a matching ${nextMediaType === 'tv' ? 'TV' : 'movie'} genre for ${genre.name}.`);
      return;
    }

    setSwitchNotice('');
    navigate({
      pathname: `/discover/genre/${nextMediaType}/${slugifyGenre(targetGenre.name)}`,
      search: searchParams.toString(),
    });
  };

  return (
    <div className="min-h-screen bg-ink text-foreground">
      <Navbar />
      <main className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-28 sm:px-8">
        <button
          type="button"
          onClick={goBack}
          className="mb-6 inline-flex items-center gap-2 rounded-full border border-ink-border px-4 py-2
                     text-sm font-semibold text-muted transition hover:border-brand hover:text-white"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M19 12H5m7 7-7-7 7-7" />
          </svg>
          Back to Discover
        </button>

        {genresLoading && (
          <div className="mb-8 h-64 animate-pulse rounded-2xl bg-ink-raised sm:h-80" aria-label="Loading genre" />
        )}

        {genresError && (
          <div className="rounded-xl border border-brand/30 bg-brand/5 px-4 py-8 text-center">
            <p className="mb-3 text-sm text-muted">{genresError.message}</p>
            <button
              type="button"
              onClick={reloadGenres}
              className="rounded-md bg-brand px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-dark"
            >
              Retry genres
            </button>
          </div>
        )}

        {!genresLoading && !genresError && (!validMediaType || !genre) && (
          <section className="rounded-2xl border border-ink-border bg-ink-soft px-6 py-12 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-light">Collection unavailable</p>
            <h1 className="mt-3 font-display text-3xl font-semibold text-white">We couldn’t find that genre</h1>
            <p className="mt-3 text-sm text-muted">The link may be incorrect, or TMDb no longer lists this genre.</p>
            <Link to={discoverPath} className="mt-6 inline-flex rounded-md bg-brand px-5 py-3 text-sm font-bold text-white transition hover:bg-brand-dark">
              Browse all genres
            </Link>
          </section>
        )}

        {!genresLoading && !genresError && validMediaType && genre && (
          <>
            <SectionHeading as="h1" className="mb-6 text-3xl md:text-4xl">
              {genre.name}
            </SectionHeading>

            <section className="mb-8 rounded-2xl border border-ink-border bg-ink-soft p-4 sm:p-6" aria-label="Catalogue filters">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-light">Browse collection</p>
                  <p className="mt-1 text-sm text-muted">Fine-tune what you want to watch.</p>
                </div>
                <div className="inline-flex rounded-full border border-ink-border bg-ink p-1" aria-label="Content type">
                  {[
                    { id: 'movie', label: 'Movies' },
                    { id: 'tv', label: 'TV Shows' },
                  ].map((type) => (
                    <button
                      key={type.id}
                      type="button"
                      aria-pressed={mediaType === type.id}
                      onClick={() => switchMediaType(type.id)}
                      className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                        mediaType === type.id ? 'bg-brand text-white shadow' : 'text-muted hover:text-white'
                      }`}
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </div>

              {switchNotice && <p role="status" className="mb-4 text-sm text-red-200">{switchNotice}</p>}

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span className="font-semibold text-white">Language</span>
                  <select
                    value={languageCode}
                    onChange={(event) => updateFilter('language', event.target.value)}
                    className="min-w-36 rounded-full border border-ink-border bg-ink px-4 py-2.5 text-sm text-white outline-none transition focus:border-brand"
                  >
                    <option value="">All languages</option>
                    {LANGUAGES.map((language) => (
                      <option key={language.code} value={language.code}>{language.name}</option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-sm text-muted">
                  <span className="font-semibold text-white">Min rating</span>
                  <select
                    value={minRating}
                    onChange={(event) => updateFilter('rating', event.target.value)}
                    className="rounded-full border border-ink-border bg-ink px-4 py-2.5 text-sm text-white outline-none transition focus:border-brand"
                  >
                    <option value="">Any</option>
                    {[5, 6, 7, 8, 9].map((rating) => <option key={rating} value={rating}>{rating}+</option>)}
                  </select>
                </label>

                <label className="flex items-center gap-2 text-sm text-muted">
                  <span className="font-semibold text-white">Sort</span>
                  <select
                    value={sortBy}
                    onChange={(event) => updateFilter('sort', event.target.value === 'popularity.desc' ? '' : event.target.value)}
                    className="rounded-full border border-ink-border bg-ink px-4 py-2.5 text-sm text-white outline-none transition focus:border-brand"
                  >
                    {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold text-white">Years</span>
                  <label>
                    <span className="sr-only">From year</span>
                    <input
                      type="number"
                      min="1900"
                      max={new Date().getFullYear()}
                      placeholder="From"
                      value={yearFrom}
                      onChange={(event) => updateFilter('from', event.target.value)}
                      className="w-24 rounded-full border border-ink-border bg-ink px-3 py-2.5 text-white outline-none placeholder:text-muted focus:border-brand"
                    />
                  </label>
                  <span className="text-muted">–</span>
                  <label>
                    <span className="sr-only">To year</span>
                    <input
                      type="number"
                      min="1900"
                      max={new Date().getFullYear()}
                      placeholder="To"
                      value={yearTo}
                      onChange={(event) => updateFilter('to', event.target.value)}
                      className="w-24 rounded-full border border-ink-border bg-ink px-3 py-2.5 text-white outline-none placeholder:text-muted focus:border-brand"
                    />
                  </label>
                </div>

                {FILTER_KEYS.some((key) => searchParams.has(key)) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-full border border-ink-border px-4 py-2 text-sm font-semibold text-muted transition hover:border-brand hover:text-white"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </section>

            <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
              <div>
                <SectionHeading as="h2" className="text-xl md:text-2xl">Titles</SectionHeading>
                <p className="mt-1 text-sm text-muted">
                  {yearRangeInvalid ? 'Choose a valid year range to view titles.' : 'Scroll to discover more titles.'}
                </p>
              </div>
            </div>
            <DiscoverResults
              key={JSON.stringify([mediaType, genre.id, ...FILTER_KEYS.map((key) => searchParams.get(key) ?? '')])}
              restoreCache={navigationType === 'POP'}
              mediaType={mediaType}
              genreId={String(genre.id)}
              languageCode={languageCode}
              yearFrom={yearFrom}
              yearTo={yearTo}
              minRating={minRating}
              sortBy={sortBy}
            />
          </>
        )}
      </main>
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-20 right-4 z-40 flex h-10 w-10 items-center justify-center rounded-full
                     border border-white/10 bg-ink-raised/80 text-white/70 shadow-lg backdrop-blur
                     transition hover:border-white/25 hover:bg-ink-raised hover:text-white
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:bottom-6"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m6 14 6-6 6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}
