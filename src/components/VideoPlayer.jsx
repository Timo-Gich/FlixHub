import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { hasPriorAppPath } from '../services/appNavigation';
import { usePlayer } from '../context/PlayerContext';
import ServerDropdown from './ServerDropdown';

// Third-party player notice visibility timing.
const NOTE_VISIBLE_MS = 5000; // How long the note stays fully shown.
const NOTE_FADE_MS = 1000; // Fade-out duration (matches the CSS transition).

/**
 * Shared movie / TV player chrome with a server dropdown and layout slot.
 *
 * The actual <iframe> is owned by GlobalPlayer (mounted above <Routes>) so it
 * stays alive across navigation between /watch/* and the rest of the app
 * without ever reloading or resetting to the provider thumbnail.
 */
export default function VideoPlayer({
  type,
  id,
  season,
  episode,
  servers,
  rawId,
  title,
  poster,
  nowLabel,
  backHref,
  prevHref,
  nextHref,
  iframeTitle,
  notice,
}) {
  const location = useLocation();
  const slotRef = useRef(null);
  const {
    media,
    isMinimized,
    setIsMinimized,
    registerSlot,
    clearSlot,
    servers: activeServers,
    activeServerId,
    selectServer,
    imdbLoading,
    startPlayback,
    updateMediaMeta,
  } = usePlayer();

  // Track the third-party notice lifecycle: visible → fading → hidden.
  const [noticeState, setNoticeState] = useState('');

  const validId = rawId
    ? id != null && id !== ''
    : id != null && !Number.isNaN(Number(id));
  const seasonNum = season != null ? Number(season) : undefined;
  const episodeNum = episode != null ? Number(episode) : undefined;
  const validSeason = season == null || !Number.isNaN(seasonNum);
  const validEpisode = episode == null || !Number.isNaN(episodeNum);
  const isPlayable = validId && (type === 'tv' ? validSeason && validEpisode : true);

  // Keep latest metadata in a ref so playback starts immediately without
  // waiting for TMDb details or unminimizing when details arrive later.
  const metaRef = useRef({ title, poster, iframeTitle });
  metaRef.current = { title, poster, iframeTitle };

  useEffect(() => {
    if (!isPlayable) return;
    startPlayback({
      mediaId: id,
      mediaType: type,
      season: type === 'tv' ? seasonNum : undefined,
      episode: type === 'tv' ? episodeNum : undefined,
      servers,
      rawId: Boolean(rawId),
      ...metaRef.current,
    });
  }, [isPlayable, id, type, seasonNum, episodeNum, servers, rawId, startPlayback]);

  useEffect(() => {
    if (!isPlayable) return;
    updateMediaMeta({
      mediaId: id,
      mediaType: type,
      season: type === 'tv' ? seasonNum : undefined,
      episode: type === 'tv' ? episodeNum : undefined,
      rawId: Boolean(rawId),
      title,
      poster,
      iframeTitle,
    });
  }, [isPlayable, id, type, seasonNum, episodeNum, rawId, title, poster, iframeTitle, updateMediaMeta]);

  useLayoutEffect(() => {
    const el = slotRef.current;
    if (!isPlayable || !el) return undefined;
    registerSlot(el);
    return () => {
      clearSlot(el);
    };
  }, [isPlayable, registerSlot, clearSlot]);

  useEffect(() => {
    const fade = setTimeout(() => setNoticeState('fading'), NOTE_VISIBLE_MS);
    const hide = setTimeout(
      () => setNoticeState('hidden'),
      NOTE_VISIBLE_MS + NOTE_FADE_MS,
    );
    return () => {
      clearTimeout(fade);
      clearTimeout(hide);
    };
  }, []);

  const backPathname = backHref?.split('?')[0];
  const restoreRouteScroll = backPathname
    ? hasPriorAppPath(location.key, backPathname)
    : false;

  const handleResume = () => {
    if (!isPlayable) return;
    startPlayback({
      mediaId: id,
      mediaType: type,
      season: type === 'tv' ? seasonNum : undefined,
      episode: type === 'tv' ? episodeNum : undefined,
      servers,
      rawId: Boolean(rawId),
      ...metaRef.current,
    });
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-ink text-foreground">
      {/* Always-visible top bar (kept above the docked GlobalPlayer iframe) */}
      <div className="relative z-40 flex items-center gap-3 border-b border-ink-border bg-ink-raised px-3 py-2.5 text-sm shadow-md">
        <Link
          to={backHref}
          replace
          state={{ restoreRouteScroll }}
          className="inline-flex w-fit shrink-0 items-center gap-2 rounded-md bg-ink-raised px-3 py-1.5
                     font-semibold text-white ring-1 ring-ink-border transition
                     hover:bg-brand hover:text-white"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back
        </Link>
        {(prevHref || nextHref) && (
          <span
            role="group"
            aria-label="Episode navigation"
            className="inline-flex items-center gap-1"
          >
            {prevHref && (
              <Link
                to={prevHref}
                replace
                aria-label="Previous episode"
                title="Previous episode"
                className="inline-flex w-fit items-center justify-center rounded-md bg-ink-raised px-2 py-1.5
                           text-white ring-1 ring-ink-border transition hover:bg-brand hover:text-white"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
              </Link>
            )}
            {nextHref && (
              <Link
                to={nextHref}
                replace
                aria-label="Next episode"
                title="Next episode"
                className="inline-flex w-fit items-center justify-center rounded-md bg-ink-raised px-2 py-1.5
                           text-white ring-1 ring-ink-border transition hover:bg-brand hover:text-white"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="-scale-x-100 h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
              </Link>
            )}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-sm text-muted">{nowLabel}</span>
        <ServerDropdown
          servers={activeServers}
          activeServerId={activeServerId}
          onSelect={selectServer}
          loadingImdb={imdbLoading}
        />
      </div>

      {/* Player layout slot (GlobalPlayer docks its persistent iframe here) */}
      <div ref={slotRef} className="relative flex-1 bg-ink">
        {!isPlayable ? (
          <div className="flex h-full min-h-[50vh] items-center justify-center px-6">
            <div className="mx-auto max-w-xl text-center">
              <h1 className="text-2xl font-black text-white">Player unavailable</h1>
              <p className="mt-3 text-sm text-muted">
                The source for this title could not be loaded. Try a different server.
              </p>
            </div>
          </div>
        ) : !media ? (
          <div className="flex h-full min-h-[50vh] items-center justify-center px-6">
            <div className="mx-auto max-w-xl text-center">
              <h1 className="text-2xl font-black text-white">Player closed</h1>
              <button
                type="button"
                onClick={handleResume}
                className="mt-4 inline-flex items-center rounded-md bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Resume playback
              </button>
            </div>
          </div>
        ) : isMinimized ? (
          <div className="flex h-full min-h-[50vh] items-center justify-center px-6">
            <div className="mx-auto max-w-xl text-center">
              <h1 className="text-2xl font-black text-white">Playing in mini-player</h1>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="mt-4 inline-flex items-center rounded-md bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Restore player
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Third-party ad-blocker notice — auto-fades after a few seconds */}
      {notice && noticeState !== 'hidden' && !isMinimized && (
        <div
          role="status"
          className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-ink/90
                     px-4 pb-3 pt-2 text-center text-xs leading-relaxed text-muted
                     transition-opacity duration-1000
                     ${noticeState === 'fading' ? 'opacity-0' : 'opacity-100'}`}
        >
          {notice}
        </div>
      )}
    </div>
  );
}