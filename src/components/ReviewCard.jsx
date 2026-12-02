import { useState } from 'react';
import { getImageUrl } from '../services/tmdbService';

const REVIEW_PREVIEW_LENGTH = 280;

function formatReviewDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function getAvatarUrl(path) {
  if (!path) return null;
  if (path.startsWith('/https://') || path.startsWith('/http://')) return path.slice(1);
  return getImageUrl(path, 185);
}

function getInitials(name) {
  return (name || 'TMDb user')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function ReviewRating({ value }) {
  const rating = value == null ? null : Number(value);
  if (rating === null || !Number.isFinite(rating) || rating < 0 || rating > 10) return null;

  return (
    <div
      className="shrink-0 text-xs font-bold text-brand-light"
      aria-label={`Rated ${rating} out of 10`}
    >
      <span aria-hidden="true">★ </span>{rating}/10
    </div>
  );
}

export default function ReviewCard({ review }) {
  const [expanded, setExpanded] = useState(false);
  const isSpoiler = review.spoiler === true;
  const content = review.content || '';
  const isLong = content.length > REVIEW_PREVIEW_LENGTH;
  const date = formatReviewDate(review.created_at);
  const author = review.author || 'TMDb user';
  const avatarUrl = getAvatarUrl(review.author_details?.avatar_path);

  return (
    <article className="grid gap-3 rounded-lg border border-ink-border bg-ink-soft p-3 sm:grid-cols-[minmax(0,180px)_1fr] sm:gap-4 sm:p-4">
      <div className="flex min-w-0 items-center gap-3 sm:items-start">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt=""
            loading="lazy"
            className="h-11 w-11 shrink-0 rounded-full border border-ink-border object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-ink-border bg-ink-raised text-sm font-bold text-muted"
          >
            {getInitials(author)}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-foreground">{author}</h3>
          {date && (
            <time dateTime={review.created_at} className="mt-0.5 block text-xs text-muted">
              {date}
            </time>
          )}
        </div>
      </div>

      <div className="min-w-0">
        <ReviewRating value={review.author_details?.rating} />

        <div className="text-sm leading-5 text-foreground/90">
          {isSpoiler && !expanded ? (
            <div className="rounded-md border border-brand/30 bg-ink-raised px-3 py-2">
              <p className="text-sm font-semibold text-foreground">This review is marked as a spoiler.</p>
              <button
                type="button"
                onClick={() => setExpanded(true)}
                aria-expanded="false"
                className="mt-1 text-xs font-bold text-brand-light transition hover:text-white"
              >
                Reveal review
              </button>
            </div>
          ) : (
            <>
              <p className="whitespace-pre-line break-words">
                {expanded ? content : isLong ? `${content.slice(0, REVIEW_PREVIEW_LENGTH).trimEnd()}…` : content}
              </p>
              {(isLong || isSpoiler) && (
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  aria-expanded={expanded}
                  className="mt-1 text-xs font-bold text-brand-light transition hover:text-white"
                >
                  {expanded ? 'Show less' : 'Read more'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
