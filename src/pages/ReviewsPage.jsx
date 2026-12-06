import { useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import ReviewCard from '../components/ReviewCard';
import { useMovieData } from '../hooks/useMovieData';
import useAppBack from '../hooks/useAppBack';
import {
  fetchMovieDetails,
  fetchTVDetails,
  fetchTitleReviews,
} from '../services/tmdbService';

export default function ReviewsPage({ mediaType }) {
  const goBack = useAppBack();
  const { id } = useParams();
  const [page, setPage] = useState(1);
  const [reviews, setReviews] = useState([]);
  const fetchDetails = mediaType === 'movie' ? fetchMovieDetails : fetchTVDetails;
  const { data: title, loading: titleLoading, error: titleError, reload: reloadTitle } = useMovieData(
    () => fetchDetails(id),
    [mediaType, id],
    { cacheKey: `${mediaType}-details:${id}` },
  );
  const { data: reviewPage, loading: reviewsLoading, error: reviewsError, reload: reloadReviews } = useMovieData(
    () => fetchTitleReviews(mediaType, id, { page }),
    [mediaType, id, page],
    { cacheKey: `reviews:${mediaType}:${id}:${page}` },
  );
  const pageReady = !reviewsLoading && reviewPage?.page === page;

  useEffect(() => {
    if (!pageReady) return;
    setReviews((current) => {
      const seen = new Set(current.map((review) => review.id));
      return [...current, ...(reviewPage.results ?? []).filter((review) => !seen.has(review.id))];
    });
  }, [pageReady, reviewPage]);

  const totalResults = reviewPage?.total_results ?? reviews.length;
  const totalPages = reviewPage?.total_pages ?? page;
  const titleName = title?.title || title?.name || 'Title';
  const detailPath = `/${mediaType}/${id}`;
  const loading = titleLoading || (reviewsLoading && reviews.length === 0);
  const error = titleError || reviewsError;

  return (
    <div className="min-h-screen bg-ink text-foreground">
      <Navbar />
      <main className="mx-auto min-h-[70vh] w-full max-w-5xl px-4 py-6 sm:px-8">
        <button
          type="button"
          onClick={goBack}
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-brand-light transition hover:text-white"
        >
          <span aria-hidden="true">←</span>
          Back to {titleName}
        </button>

        <div className="mb-4">
          <h1 className="text-xl font-black text-white sm:text-2xl">Reviews</h1>
          <p className="mt-1 text-sm text-muted">{titleName}</p>
          {!loading && !error && (
            <p className="mt-1 text-xs text-muted">
              {totalResults} {totalResults === 1 ? 'review' : 'reviews'}
            </p>
          )}
        </div>

        {loading && (
          <div aria-label="Loading reviews" className="space-y-2.5">
            {[0, 1, 2].map((item) => (
              <div key={item} aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-ink-raised" />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-ink-border bg-ink-soft p-5">
            <p className="text-sm text-muted">Reviews couldn’t be loaded: {error.message}</p>
            <button
              type="button"
              onClick={titleError ? reloadTitle : reloadReviews}
              className="mt-3 text-sm font-semibold text-brand-light transition hover:text-white"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && reviews.length === 0 && (
          <p className="rounded-lg border border-ink-border bg-ink-soft p-5 text-sm text-muted">
            No reviews are available yet.
          </p>
        )}

        {reviews.length > 0 && (
          <>
            <div className="space-y-2.5">
              {reviews.map((review) => <ReviewCard key={review.id} review={review} />)}
            </div>
            {page < totalPages && (
              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={!pageReady}
                  className="rounded-md border border-ink-border px-4 py-2 text-sm font-bold text-white transition hover:border-brand hover:bg-brand/10 disabled:cursor-wait disabled:opacity-60"
                >
                  {reviewsLoading ? 'Loading…' : 'Load more reviews'}
                </button>
              </div>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
