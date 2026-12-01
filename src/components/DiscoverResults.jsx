import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MovieCard from './MovieCard';
import { discoverTitles } from '../services/tmdbService';

const resultCache = new Map();
const RESULT_CACHE_LIMIT = 6;
const RESULT_CACHE_STORAGE_PREFIX = 'flixhub.discoverResults.';
const RESULT_CACHE_INDEX_KEY = 'flixhub.discoverResults.keys';

function readCachedResults(key) {
  if (resultCache.has(key)) {
    const value = resultCache.get(key);
    resultCache.delete(key);
    resultCache.set(key, value);
    return value;
  }

  let raw;
  try {
    raw = sessionStorage.getItem(`${RESULT_CACHE_STORAGE_PREFIX}${encodeURIComponent(key)}`);
  } catch (error) {
    console.error('Unable to restore the previous Discover catalogue.', error);
    return null;
  }
  if (!raw) return null;

  let value;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    sessionStorage.removeItem(`${RESULT_CACHE_STORAGE_PREFIX}${encodeURIComponent(key)}`);
    return null;
  }
  if (
    !value
    || !Array.isArray(value.results)
    || !Number.isInteger(value.page)
    || typeof value.hasMore !== 'boolean'
  ) {
    sessionStorage.removeItem(`${RESULT_CACHE_STORAGE_PREFIX}${encodeURIComponent(key)}`);
    return null;
  }

  resultCache.set(key, value);
  while (resultCache.size > RESULT_CACHE_LIMIT) {
    resultCache.delete(resultCache.keys().next().value);
  }
  return value;
}

function rememberResults(key, value) {
  resultCache.delete(key);
  resultCache.set(key, value);
  while (resultCache.size > RESULT_CACHE_LIMIT) {
    resultCache.delete(resultCache.keys().next().value);
  }

  try {
    const rawKeys = sessionStorage.getItem(RESULT_CACHE_INDEX_KEY);
    const storedKeys = rawKeys ? JSON.parse(rawKeys) : [];
    const keys = [...storedKeys.filter((item) => item !== key), key];
    sessionStorage.setItem(`${RESULT_CACHE_STORAGE_PREFIX}${encodeURIComponent(key)}`, JSON.stringify(value));
    while (keys.length > RESULT_CACHE_LIMIT) {
      sessionStorage.removeItem(`${RESULT_CACHE_STORAGE_PREFIX}${encodeURIComponent(keys.shift())}`);
    }
    sessionStorage.setItem(RESULT_CACHE_INDEX_KEY, JSON.stringify(keys));
  } catch (error) {
    console.error('Unable to preserve the previous Discover catalogue.', error);
  }
}

export default function DiscoverResults({
  mediaType,
  genreId,
  languageCode,
  yearFrom,
  yearTo,
  minRating,
  sortBy,
  restoreCache = false,
}) {
  const yearRangeInvalid = Boolean(yearFrom && yearTo && Number(yearFrom) > Number(yearTo));
  const dateField = mediaType === 'tv' ? 'first_air_date' : 'primary_release_date';
  const filters = useMemo(() => ({
    ...(genreId ? { with_genres: genreId } : {}),
    ...(languageCode ? { with_original_language: languageCode } : {}),
    ...(yearFrom && !yearRangeInvalid ? { [`${dateField}.gte`]: `${yearFrom}-01-01` } : {}),
    ...(yearTo && !yearRangeInvalid ? { [`${dateField}.lte`]: `${yearTo}-12-31` } : {}),
    ...(minRating ? { 'vote_average.gte': minRating } : {}),
    sort_by: sortBy === 'release_date.desc'
      ? `${dateField}.desc`
      : sortBy === 'original_title.asc'
        ? `${mediaType === 'tv' ? 'name' : 'original_title'}.asc`
        : sortBy,
  }), [
    dateField,
    genreId,
    languageCode,
    mediaType,
    minRating,
    sortBy,
    yearFrom,
    yearRangeInvalid,
    yearTo,
  ]);
  const cacheKey = JSON.stringify([mediaType, filters]);
  const cachedResults = useMemo(
    () => restoreCache ? readCachedResults(cacheKey) : null,
    [cacheKey, restoreCache],
  );
  const [results, setResults] = useState(() => cachedResults?.results ?? []);
  const [loading, setLoading] = useState(() => !cachedResults);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(() => cachedResults?.hasMore ?? true);
  const [retryCount, setRetryCount] = useState(0);
  const resultsRef = useRef(cachedResults?.results ?? []);
  const pageRef = useRef(cachedResults?.page ?? 1);
  const loadingRef = useRef(false);
  const requestIdRef = useRef(0);
  const sentinelRef = useRef(null);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore || yearRangeInvalid) return;
    loadingRef.current = true;
    setLoadingMore(true);
    setError(null);
    const requestId = requestIdRef.current;
    const page = pageRef.current + 1;

    try {
      const response = await discoverTitles(mediaType, filters, { page });
      if (requestId !== requestIdRef.current) return;

      const nextResults = (response.results ?? [])
        .map((item) => ({ ...item, media_type: mediaType }));
      const nextPage = response.page ?? page;
      const nextHasMore = nextPage < Math.min(response.total_pages ?? nextPage, 500);
      const seen = new Set(resultsRef.current.map((item) => `${mediaType}-${item.id}`));
      const uniqueResults = nextResults.filter((item) => {
        const key = `${mediaType}-${item.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const combined = [...resultsRef.current, ...uniqueResults];
      resultsRef.current = combined;
      setResults(combined);
      rememberResults(cacheKey, { results: combined, page: nextPage, hasMore: nextHasMore });
      pageRef.current = nextPage;
      setHasMore(nextHasMore);
    } catch (requestError) {
      if (requestId === requestIdRef.current) setError(requestError);
    } finally {
      if (requestId === requestIdRef.current) {
        loadingRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [cacheKey, filters, hasMore, mediaType, yearRangeInvalid]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    let active = true;

    if (cachedResults) {
      resultsRef.current = cachedResults.results;
      pageRef.current = cachedResults.page;
      loadingRef.current = false;
      setResults(cachedResults.results);
      setLoading(false);
      setLoadingMore(false);
      setError(null);
      setHasMore(cachedResults.hasMore);
      return () => {
        active = false;
        if (requestIdRef.current === requestId) requestIdRef.current += 1;
      };
    }

    pageRef.current = 1;
    resultsRef.current = [];
    loadingRef.current = false;
    setResults([]);
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setHasMore(true);

    if (yearRangeInvalid) {
      setLoading(false);
      setHasMore(false);
      return () => {
        active = false;
        if (requestIdRef.current === requestId) requestIdRef.current += 1;
      };
    }

    loadingRef.current = true;
    discoverTitles(mediaType, filters, { page: 1 })
      .then((response) => {
        if (!active || requestId !== requestIdRef.current) return;
        const seen = new Set();
        const firstPage = (response.results ?? [])
          .filter((item) => {
            const key = `${mediaType}-${item.id}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .map((item) => ({ ...item, media_type: mediaType }));
        const page = response.page ?? 1;
        const nextHasMore = page < Math.min(response.total_pages ?? page, 500);
        resultsRef.current = firstPage;
        setResults(firstPage);
        pageRef.current = page;
        setHasMore(nextHasMore);
        rememberResults(cacheKey, { results: firstPage, page, hasMore: nextHasMore });
      })
      .catch((requestError) => {
        if (active && requestId === requestIdRef.current) setError(requestError);
      })
      .finally(() => {
        if (!active || requestId !== requestIdRef.current) return;
        loadingRef.current = false;
        setLoading(false);
      });

    return () => {
      active = false;
      if (requestIdRef.current === requestId) {
        requestIdRef.current += 1;
        loadingRef.current = false;
      }
    };
  }, [cacheKey, cachedResults, filters, mediaType, retryCount, yearRangeInvalid]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading || loadingMore || error) return undefined;
    if (!('IntersectionObserver' in window)) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { rootMargin: '500px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [error, hasMore, loadMore, loading, loadingMore]);

  const retry = () => {
    if (results.length === 0) {
      setError(null);
      setRetryCount((count) => count + 1);
      return;
    }
    loadMore();
  };

  return (
    <section aria-label="Discover results" aria-live="polite">
      {loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="aspect-[2/3] animate-pulse rounded-md bg-ink-raised" />
          ))}
        </div>
      )}

      {!loading && yearRangeInvalid && (
        <p className="rounded-xl border border-ink-border bg-ink-soft px-4 py-8 text-center text-sm text-muted">
          The start year must be earlier than or equal to the end year.
        </p>
      )}

      {!loading && !yearRangeInvalid && results.length === 0 && !error && (
        <p className="rounded-xl border border-ink-border bg-ink-soft px-4 py-10 text-center text-sm text-muted">
          No titles found for these filters.
        </p>
      )}

      {results.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {results.map((movie) => (
            <MovieCard key={`${mediaType}-${movie.id}`} movie={movie} />
          ))}
        </div>
      )}

      {error && (
        <div className="my-8 rounded-xl border border-brand/30 bg-brand/5 px-4 py-6 text-center">
          <p className="mb-2 font-semibold text-white">
            {results.length > 0 ? 'We couldn’t load more titles.' : 'We couldn’t load titles.'}
          </p>
          <p className="mx-auto mb-4 max-w-lg text-sm text-muted">{error.message}</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-md bg-brand px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-dark"
          >
            Try again
          </button>
        </div>
      )}

      {hasMore && !yearRangeInvalid && (
        <div ref={sentinelRef} className="h-8" aria-hidden="true" />
      )}
      {!loading && hasMore && !yearRangeInvalid && !error && (
        <div className="flex flex-col items-center gap-3 py-6">
          {loadingMore && <p className="text-sm text-muted" role="status">Loading more titles…</p>}
          <button
            type="button"
            onClick={(event) => {
              event.currentTarget.blur();
              loadMore();
            }}
            disabled={loadingMore}
            className="rounded-full border border-ink-border px-5 py-2 text-sm font-semibold text-muted
                       transition hover:border-brand hover:text-white disabled:cursor-wait disabled:opacity-60"
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
      {!loading && !hasMore && results.length > 0 && (
        <p className="py-8 text-center text-sm text-muted">You’re all caught up.</p>
      )}
    </section>
  );
}
