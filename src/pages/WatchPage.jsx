import { useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import VideoPlayer from '../components/VideoPlayer';
import { fetchMovieDetails } from '../services/tmdbService';
import { useMovieData } from '../hooks/useMovieData';
import { useLibrary } from '../hooks/useLibrary.jsx';
import { usePlayer } from '../context/PlayerContext';

/**
 * /watch/:id - movie player with a server selector (2Embed / VidSrc / VidCore).
 * Logs to history and tracks approximate watch progress for Continue Watching.
 */
export default function WatchPage() {
  const { id } = useParams();
  const { logPlayed, updateProgress } = useLibrary();
  const { startPlayback } = usePlayer();
  const hasValidId = id !== undefined && !Number.isNaN(Number(id));

  // Load the real title so the top bar can show it after "Now playing".
  const { data: details, loading: detailsLoading } = useMovieData(
    () => fetchMovieDetails(id),
    [id],
  );

  // Register this title with the global mini-player so playback survives
  // navigation away from the watch route (the mini-player takes over once
  // minimized / the user leaves /watch). GlobalPlayer defers to VideoPlayer
  // while on a watch route, so this only surfaces as the mini-player.
  useEffect(() => {
    if (hasValidId && details?.id) {
      startPlayback({
        mediaId: id,
        mediaType: 'movie',
        serverId: 'server1',
        title: details.title,
        poster: details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : null,
      });
    }
  }, [id, details?.id, hasValidId, startPlayback]);

  // Auto-log to history once the movie is known (fires on "play").
  useEffect(() => {
    if (details?.id) logPlayed(details);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [details?.id]);

  // Track approx. watch progress (time spent) for Continue Watching.
  const progressRef = useRef(0);
  useEffect(() => {
    if (!details?.id) return;
    const durationSeconds = Math.round((details.runtime || 0) * 60);
    progressRef.current = 0;
    const write = () => {
      progressRef.current += 5;
      updateProgress(details.id, progressRef.current, durationSeconds);
    };
    const idHandle = setInterval(write, 5000);
    const cleanup = () => {
      clearInterval(idHandle);
      if (progressRef.current > 0) {
        updateProgress(details.id, progressRef.current, durationSeconds);
      }
    };
    return cleanup;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [details?.id]);

  const nowLabel = hasValidId
    ? detailsLoading
      ? 'Now playing - Loading...'
      : details?.title
        ? `Now playing - ${details.title}`
        : `Now playing - TMDb #${id}`
    : 'Movie player';
  const backHref = hasValidId ? `/movie/${id}` : '/';
  const iframeTitle = hasValidId ? `Movie ${id} player` : 'Movie player';
  const notice = (
    <p>
      This movie is delivered by a third-party embedded player and may contain
      advertisements. For a clean, uninterrupted experience, consider using an
      ad-blocker while streaming.
    </p>
  );

  return (
    <VideoPlayer
      type="movie"
      id={id}
      nowLabel={nowLabel}
      backHref={backHref}
      iframeTitle={iframeTitle}
      notice={notice}
    />
  );
}
