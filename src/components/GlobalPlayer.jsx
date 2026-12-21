import { useState, useRef, useEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';
import useEmbedServer from '../hooks/useEmbedServer';
import useDelayedLoadingMessage, { SLOW_LOADING_MESSAGE } from '../hooks/useDelayedLoadingMessage';

const NOTE_VISIBLE_MS = 5000;
const NOTE_FADE_MS = 1000;

export default function GlobalPlayer() {
  const {
    media,
    isMinimized,
    playerSize,
    setPlayerSize,
    position,
    setPosition,
    changeServer,
    closePlayer,
    toggleExpand,
    isWatchRoute,
  } = usePlayer();

  const { mediaId, mediaType, season, episode, serverId, title } = media ?? {};

  const {
    servers: activeServers,
    activeServerId,
    source,
    imdbLoading,
  } = useEmbedServer({
    type: mediaType,
    id: mediaId,
    season,
    episode,
    validateId: true,
  });

  useEffect(() => {
    if (activeServerId && activeServerId !== serverId) {
      changeServer(activeServerId);
    }
  }, [activeServerId, serverId, changeServer]);

  const [playerLoading, setPlayerLoading] = useState(true);
  const [noticeState, setNoticeState] = useState('');

  // Track iframe src changes for verification
  const prevSrcRef = useRef(source);
  useEffect(() => {
    if (source !== prevSrcRef.current) {
      console.log('IFRAME SRC CHANGED', prevSrcRef.current, source);
      prevSrcRef.current = source;
    }
  }, [source]);

  useEffect(() => {
    setPlayerLoading(true);
  }, [source]);

  const activeServer = activeServers.find((s) => s.id === activeServerId);
  const showSpinner = playerLoading || (imdbLoading && activeServer?.usesImdb);
  const showSlowLoadingMessage = useDelayedLoadingMessage(
    showSpinner,
    `${activeServerId}:${source ?? ''}`,
  );

  // Refs and drag handlers must be declared before any early return so the
  // order of Hooks calls is identical on every render (Rules of Hooks).
  const dragRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  const handlePointerDown = (e) => {
    if (window.innerWidth < 768) return;
    if (e.target.closest('button') || e.target.closest('select')) return;
    dragRef.current = true;
    const currentWidth = playerSize === 'small' ? 400 : 520;
    dragOffsetRef.current = {
      x: e.clientX - (position.x !== null ? position.x : window.innerWidth - currentWidth - 16),
      y: e.clientY - (position.y !== null ? position.y : window.innerHeight - (currentWidth * 9 / 16 + 40) - 16),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current) return;
    const newX = e.clientX - dragOffsetRef.current.x;
    const newY = e.clientY - dragOffsetRef.current.y;
    const width = playerSize === 'small' ? 400 : 520;
    const height = width * (9 / 16) + 40;
    const boundedX = Math.max(8, Math.min(window.innerWidth - width - 8, newX));
    const boundedY = Math.max(8, Math.min(window.innerHeight - height - 8, newY));
    setPosition({ x: boundedX, y: boundedY });
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current) return;
    dragRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  if (!media) return null;

  // While on a watch route and not minimized, the watch page's own VideoPlayer
  // renders the inline player; GlobalPlayer only surfaces as the mini-player
  // (fixed, bottom-right) once the user leaves /watch or minimizes.
  if (isWatchRoute && !isMinimized) return null;

  const iframeTitle =
    mediaType === 'tv'
      ? `${title || 'Series'} S${season} E${episode} player`
      : `${title || 'Movie'} player`;

  const displayTitle =
    mediaType === 'tv'
      ? `${title || 'Series'} · S${season} E${episode}`
      : title || 'Movie';

  const shouldBeInline = isWatchRoute && !isMinimized;
  const desktopWidthPx = playerSize === 'small' ? 400 : 520;

  return (
    <div
      tabIndex={0}
      aria-live="polite"
      aria-label={`Video player: ${displayTitle}`}
      className={`z-50 overflow-hidden rounded-lg shadow-2xl bg-ink ring-1 ring-ink-border
                  transition-[width,height] duration-200 ${shouldBeInline ? 'relative w-full' : 'fixed'}`}
      style={
        shouldBeInline
          ? undefined
          : position.x !== null && position.y !== null && window.innerWidth >= 768
            ? {
                left: `${position.x}px`,
                top: `${position.y}px`,
                bottom: 'auto',
                right: 'auto',
                width: `${desktopWidthPx}px`,
              }
            : {
                bottom: '4rem', // bottom-16 to sit above BottomNav on mobile
                right: '1rem',
                left: 'auto',
                width: window.innerWidth >= 768 ? `${desktopWidthPx}px` : 'calc(100% - 2rem)',
              }
      }
    >
      {!shouldBeInline && (
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="flex items-center justify-between bg-ink-raised px-2.5 py-1.5 text-xs text-white cursor-grab active:cursor-grabbing select-none"
        >
          <span className="truncate font-medium pr-2">{displayTitle}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand();
              }}
              aria-label="Expand player"
              title="Expand player"
              className="rounded p-1 hover:bg-white/10 text-muted hover:text-white transition"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closePlayer();
              }}
              aria-label="Close player"
              title="Close player"
              className="rounded p-1 hover:bg-white/10 text-muted hover:text-white transition"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <div className={`relative bg-ink aspect-video w-full h-full block ${shouldBeInline ? 'max-w-6xl mx-auto' : ''}`}>
        {showSpinner && (
          <div
            role="status"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink/80"
          >
            <span
              className="h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent"
              aria-hidden="true"
            />
            <span className="sr-only">Loading player…</span>
            {showSlowLoadingMessage && (
              <p className="max-w-xs px-4 text-center text-xs text-muted">
                {SLOW_LOADING_MESSAGE}
              </p>
            )}
          </div>
        )}

        {source ? (
          <iframe
            src={source}
            title={iframeTitle}
            className="absolute inset-0 block aspect-video h-full w-full border-0"
            allow="autoplay; fullscreen; encrypted-media"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onLoad={() => setPlayerLoading(false)}
          />
        ) : (
          !showSpinner && (
            <div className="flex h-full items-center justify-center px-4">
              <div className="text-center">
                <p className="text-xs text-muted">Player unavailable</p>
              </div>
            </div>
          )
        )}
      </div>

      {!shouldBeInline && (
        <div
          className="absolute bottom-0 left-0 w-4 h-4 cursor-sw-resize z-20 flex items-end p-0.5 opacity-60 hover:opacity-100 hidden md:flex"
          title="Toggle size"
          onClick={() => setPlayerSize((prev) => (prev === 'small' ? 'medium' : 'small'))}
          aria-label="Toggle player size"
        >
          <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 text-muted" fill="currentColor">
            <path d="M9 1L1 9M9 5L5 9M9 9h0" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </div>
      )}
    </div>
  );
}
