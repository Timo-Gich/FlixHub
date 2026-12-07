import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchTrendingAll,
  getBackdropUrl,
  fetchMediaImages,
  getLogoUrl,
  formatRating,
  formatYear,
  isUnreleased,
} from '../services/tmdbService';
import { useMovieData } from '../hooks/useMovieData';
import { gradients } from '../data/movies';

const MAX_SLIDES = 10; // Number of trending titles in the carousel.
const ROTATE_MS = 15000; // Autoplay interval.
const heroLogoCache = new Map();
let activeHeroIndex = 0;

/**
 * Full-width, auto-rotating hero carousel backdropped by the top trending
 * movies from TMDb. Each slide shows its high-quality backdrop, title, a short
 * overview and a Play button. Rotates automatically and pauses on hover/focus.
 */
export default function Hero() {
  const { data, loading, error, reload } = useMovieData(
    fetchTrendingAll,
    [],
    { cacheKey: 'home-trending-hero' },
  );

  const slides = (data?.results ?? []).slice(0, MAX_SLIDES);
  const slideCount = slides.length;
  const [activeIndex, setActiveIndex] = useState(() => activeHeroIndex);
  const [resettingTrack, setResettingTrack] = useState(false);
  const [paused, setPaused] = useState(false);
  const [brokenBackdrops, setBrokenBackdrops] = useState({});
  // Cache of the official TMDb title logo per slide:  URL or null when absent.
  const [titleLogos, setTitleLogos] = useState({});
  // Tracks per-slide logo fetch progress to avoid duplicate / refetch loops.
  const [logoStatus, setLogoStatus] = useState({});

  // Guard against a stale active index after a reload with fewer results.
  const safeActive = slideCount ? activeIndex % slideCount : 0;
  const trackIndex = activeIndex <= slideCount ? activeIndex : safeActive;
  const trackSlides = slideCount > 1 ? [...slides, slides[0]] : slides;

  useEffect(() => {
    if (slideCount) activeHeroIndex = safeActive;
  }, [safeActive, slideCount]);

  // Give the track time to render its transition-free reset before enabling
  // transitions again, so the duplicate-to-first jump stays invisible.
  useEffect(() => {
    if (!resettingTrack) return undefined;
    let secondFrame;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => setResettingTrack(false));
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== undefined) cancelAnimationFrame(secondFrame);
    };
  }, [resettingTrack]);

  // Autoplay. Manual navigation changes activeIndex, which re-arms the timer
  // so it never flips immediately after a click.
  useEffect(() => {
    if (paused || slideCount < 2) return;
    const id = setInterval(
      () => setActiveIndex((i) => (i === slideCount - 1 ? slideCount : (i + 1) % slideCount)),
      ROTATE_MS,
    );
    return () => clearInterval(id);
  }, [paused, slideCount, safeActive]);

  const slideKey = (movie) => `${movie.media_type}-${movie.id}`;

  // Fetches the official TMDb title logo for one slide (movie or TV) and caches
  // the result. On failure it stores null so the text title stays as the
  // fallback without retrying on every render.
  const loadLogo = (movie) => {
    const key = slideKey(movie);
    if (titleLogos[key] !== undefined || logoStatus[key]) return;

    if (heroLogoCache.has(key)) {
      const url = heroLogoCache.get(key);
      setTitleLogos((prev) => ({ ...prev, [key]: url }));
      setLogoStatus((prev) => ({ ...prev, [key]: url ? 'loaded' : 'error' }));
      return;
    }

    setLogoStatus((prev) => ({ ...prev, [key]: 'loading' }));
    fetchMediaImages(movie.media_type, movie.id)
      .then((images) => {
        const url = getLogoUrl(images?.logos);
        heroLogoCache.set(key, url);
        setTitleLogos((prev) => ({ ...prev, [key]: url }));
        setLogoStatus((prev) => ({ ...prev, [key]: url ? 'loaded' : 'error' }));
      })
      .catch(() => {
        setTitleLogos((prev) => ({ ...prev, [key]: null }));
        setLogoStatus((prev) => ({ ...prev, [key]: 'error' }));
      });
  };

  // Lazily load the active slide's logo (and prefetch the next) so the carousel
  // only makes an extra TMDb call for slides that are actually shown.
  useEffect(() => {
    if (!slideCount) return;
    const active = slides[safeActive];
    if (active) loadLogo(active);
    if (slideCount > 1) {
      const next = slides[(safeActive + 1) % slideCount];
      if (next) loadLogo(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeActive, slideCount]);

  const markBackdropBroken = (id) => setBrokenBackdrops((prev) => ({ ...prev, [id]: true }));

  // If a cached logo image fails to decode/load, drop it and fall back to text.
  const markLogoBroken = (movie) => {
    setTitleLogos((prev) =>
      prev[slideKey(movie)] ? { ...prev, [slideKey(movie)]: null } : prev,
    );
  };

  const navigate = useNavigate();
  const detailUrl = (movie) =>
    movie.media_type === 'tv' ? `/tv/${movie.id}` : `/movie/${movie.id}`;
  const playUrl = (movie) =>
    movie.media_type === 'tv' ? detailUrl(movie) : `/watch/${movie.id}`;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Trending movie and TV highlights"
      aria-live="off"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className="relative h-[80vh] min-h-[540px] w-full overflow-hidden bg-ink lg:min-h-[620px]"
    >
      {/* Loading skeleton */}
      {loading && (
        <div className="absolute inset-0 flex items-end px-4 py-8 sm:px-8">
          <div className="w-full max-w-2xl space-y-4 text-left">
            <div className="h-8 w-48 animate-pulse rounded bg-ink-raised" />
            <div className="h-14 w-3/4 animate-pulse rounded bg-ink-raised" />
            <div className="h-4 w-full animate-pulse rounded bg-ink-raised" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-ink-raised" />
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center px-6">
          <div className="max-w-xl text-center">
            <h1 className="text-3xl font-black text-white">Hero unavailable</h1>
            <p className="mt-3 text-sm text-foreground/80">{error.message}</p>
            <button
              type="button"
              onClick={reload}
              className="mt-5 rounded-md bg-brand px-6 py-2.5 text-sm font-bold text-white
                         transition hover:bg-brand-dark"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && slideCount === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <p className="text-sm text-muted">No featured titles right now.</p>
        </div>
      )}

      {/* The active slide is translated into view; inactive slides cannot be interacted with. */}
      <div
        onTransitionEnd={(event) => {
          if (
            event.target === event.currentTarget &&
            event.propertyName === 'transform' &&
            trackIndex === slideCount
          ) {
            setResettingTrack(true);
            setActiveIndex(0);
          }
        }}
        className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{
          transform: `translate3d(-${trackIndex * 100}%, 0, 0)`,
          transition: resettingTrack ? 'none' : undefined,
        }}
      >
        {trackSlides.map((movie, i) => {
          const slideIndex = i === slideCount ? 0 : i;
          const isActive = i === trackIndex;
          const backdrop = brokenBackdrops[movie.id] ? null : getBackdropUrl(movie.backdrop_path, 1280);
          const originalBackdrop = backdrop
            ? getBackdropUrl(movie.backdrop_path, 'original')
            : null;
          const rating = formatRating(movie.vote_average);
          const year = formatYear(movie.release_date ?? movie.first_air_date);
          const comingSoon = isUnreleased(movie.release_date ?? movie.first_air_date);
          const title = movie.title || movie.name || 'Untitled';
          const overview = movie.overview || '';
          const logoUrl = titleLogos[slideKey(movie)] || null;

          return (
            <article
              key={`${movie.media_type}-${movie.id}${i === slideCount ? '-clone' : ''}`}
              aria-hidden={!isActive}
              onClick={() => {
                if (isActive) navigate(detailUrl(movie));
              }}
              className={`relative h-full w-full shrink-0 overflow-hidden ${
                isActive ? 'cursor-pointer' : 'pointer-events-none'
              }`}
            >
              {backdrop ? (
                <picture className="absolute inset-0">
                  {originalBackdrop && (
                    <source
                      media="(min-width: 1440px) and (min-resolution: 1.5dppx)"
                      srcSet={originalBackdrop}
                    />
                  )}
                  <img
                    src={backdrop}
                    alt=""
                    aria-hidden="true"
                    loading={
                      isActive || i === (safeActive + 1) % slideCount || i === slideCount
                        ? 'eager'
                        : 'lazy'
                    }
                    decoding="async"
                    onError={() => markBackdropBroken(movie.id)}
                    className="h-full w-full object-cover object-center"
                  />
                </picture>
              ) : (
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 bg-gradient-to-br ${gradients[slideIndex % gradients.length]}`}
                />
              )}

              {/* Keep the artwork bright, with stronger shading only behind the content. */}
              <div className="absolute inset-0 z-10 bg-gradient-to-r from-ink/25 via-ink/10 to-transparent" aria-hidden="true" />
              <div className="absolute inset-0 z-10 bg-gradient-to-t from-black/80 via-black/20 to-transparent" aria-hidden="true" />
              <div className="absolute inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-ink/15 to-transparent" aria-hidden="true" />
              <div className="absolute inset-x-0 bottom-0 z-10 h-56 bg-gradient-to-b from-transparent via-ink/70 to-ink sm:h-72" aria-hidden="true" />

              {/* Content — rendered for the active slide only */}
              {isActive && (
              <div className="absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[1600px] flex-col gap-4
                               px-4 pb-8 sm:px-8 sm:pb-12">
                <span
                  aria-label={`Top 10, number ${slideIndex + 1} trending today`}
                  className="inline-flex w-fit items-center gap-2 font-sans text-white"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-6 flex-col items-center justify-center rounded-[2px]
                               bg-brand text-[9px] font-black leading-[0.9] tracking-tight text-white"
                  >
                    <span>TOP</span>
                    <span>10</span>
                  </span>
                  <span className="text-shadow-hero text-base font-extrabold tracking-tight text-white">
                    #{slideIndex + 1} Trending Today
                  </span>
                </span>

                <h1 className="max-w-3xl text-shadow-hero text-3xl font-black leading-tight text-white
                               sm:text-4xl lg:text-5xl">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={title}
                      loading="eager"
                      onError={() => markLogoBroken(movie)}
                      className="inline-block max-h-14 w-auto max-w-full object-contain
                                 align-middle sm:max-h-20 lg:max-h-24"
                    />
                  ) : (
                    title
                  )}
                </h1>

                <p className="max-w-[510px] line-clamp-2 text-[14px] font-normal leading-[1.6] text-[#cdd0d6]">
                  {overview || 'No synopsis available for this title.'}
                </p>

                <div
                  aria-label="Title details"
                  className="flex flex-wrap items-center gap-2.5 font-display uppercase tracking-[0.16em]"
                >
                  {rating && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-black shadow-sm shadow-black/25">
                      <span aria-hidden="true">★</span>
                      <span>{rating}</span>
                    </span>
                  )}
                  {year && (
                    <>
                      {rating && <span className="text-white/45" aria-hidden="true">·</span>}
                      <span className="text-sm font-medium text-white/90">{year}</span>
                    </>
                  )}
                  {comingSoon && (
                    <span className="rounded-full border border-white/15 bg-black/35 px-2 py-0.5
                                     text-[9px] font-bold tracking-wide text-white/75">
                      Coming soon
                    </span>
                  )}
                  {movie.original_language && (
                    <>
                      {(rating || year || comingSoon) && <span className="text-white/45" aria-hidden="true">·</span>}
                      <span className="text-xs font-medium text-white/65">{movie.original_language.toUpperCase()}</span>
                    </>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(playUrl(movie));
                    }}
                    className="rounded-md bg-brand px-7 py-3 text-sm font-bold text-white shadow-md
                               shadow-brand/40 transition hover:bg-brand-dark focus:outline-none
                               focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.98]"
                  >
                    ▶ Play
                  </button>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      navigate(detailUrl(movie));
                    }}
                    className="rounded-md bg-ink-raised/80 px-7 py-3 text-sm font-bold text-white ring-1
                               ring-white/15 transition hover:bg-ink-raised focus:outline-none
                               focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.98]"
                  >
                    More Info
                  </button>
                </div>
              </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}