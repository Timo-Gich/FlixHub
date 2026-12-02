import { Link } from 'react-router-dom';
import { useMovieData } from '../hooks/useMovieData';
import { fetchTitleReviews } from '../services/tmdbService';
import ReviewCard from './ReviewCard';
import SectionHeading from './SectionHeading';

export default function ReviewsSection({ mediaType, id }) {
  const { data, loading, error, reload } = useMovieData(
    () => fetchTitleReviews(mediaType, id),
    [mediaType, id],
    { cacheKey: `reviews:${mediaType}:${id}:1` },
  );
  const reviews = data?.results ?? [];
  const reviewsPath = `/${mediaType}/${id}/reviews`;

  return (
    <section aria-label="Popular reviews" className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-8">
      <div className="mb-3 flex items-center justify-between gap-4">
        <SectionHeading className="text-lg md:text-xl">Popular Reviews</SectionHeading>
        {!loading && !error && reviews.length > 0 && (
          <Link
            to={reviewsPath}
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand-light transition hover:text-white"
          >
            View All
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>

      {loading && (
        <div aria-label="Loading reviews" className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((item) => (
            <div key={item} aria-hidden="true" className="h-36 animate-pulse rounded-lg bg-ink-raised" />
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-ink-border bg-ink-soft p-5">
          <p className="text-sm text-muted">Reviews couldn’t be loaded: {error.message}</p>
          <button
            type="button"
            onClick={reload}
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

      {!loading && !error && reviews.length > 0 && (
        <div className="space-y-2.5">
          {reviews.slice(0, 3).map((review) => (
            <ReviewCard key={review.id} review={review} />
          ))}
        </div>
      )}
    </section>
  );
}
