import { Suspense, lazy, useState, useRef, useEffect, useLayoutEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';
import useDelayedLoadingMessage, { SLOW_LOADING_MESSAGE } from '../hooks/useDelayedLoadingMessage';

// Lazy-load the Vidstack/HLS stage so it stays out of the initial bundle
// until a live HLS channel is actually played.
const LiveHlsStage = lazy(() => import('./LiveHlsStage'));

const DESKTOP_BREAKPOINT = 768;
const SMALL_WIDTH = 400;
const MEDIUM_WIDTH = 520;
const MINI_HEADER_HEIGHT = 36;
const VIEWPORT_MARGIN = 8;

function clampPosition(x, y, width, viewport) {
  const height = width * (9 / 16) + MINI_HEADER_HEIGHT;
  return {
    x: Math.max(VIEWPORT_MARGIN, Math.min(viewport.width - width - VIEWPORT_MARGIN, x)),
    y: Math.max(VIEWPORT_MARGIN, Math.min(viewport.height - height - VIEWPORT_MARGIN, y)),
  };
}

/**
 * Single persistent iframe host mounted outside <Routes>.
 *
 * Keeps ONE iframe mounted for active playback and only switches its fixed CSS
 * box between docked mode (over VideoPlayer's slot on /watch/*) and mini mode.
 */
export default function GlobalPlayer() {
  const {
    media,
    isMinimized,
    playerSize,
    setPlayerSize,
    position,
    setPosition,
    slotEl,
    servers: activeServers,
    activeServerId,
    streamType,
    source,
    hlsSource,
    imdbLoading,
    closePlayer,
    toggleExpand,
    isMediaRoute,
  } = usePlayer();

  const {
    mediaType,
    season,
    episode,
    title,
    iframeTitle: customIframeTitle,
    backHref,
  } = media ?? {};

  const [playerLoading, setPlayerLoading] = useState(Boolean(source));
  const [isDragging, setIsDragging] = useState(false);
  const [slotRect, setSlotRect] = useState(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    setPlayerLoading(Boolean(source));
  }, [source]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isDocked = isMediaRoute && !isMinimized;

  useLayoutEffect(() => {
    if (!isDocked || !slotEl) {
      setSlotRect(null);
      return undefined;
    }

    const updateRect = () => {
      const rect = slotEl.getBoundingClientRect();
      setSlotRect((prev) => {
        if (
          prev &&
          prev.left === rect.left &&
          prev.top === rect.top &&
          prev.width === rect.width &&
          prev.height === rect.height
        ) {
          return prev;
        }
        return {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
      });
    };

    updateRect();

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateRect);
      observer.observe(slotEl);
    }

    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect);
    };
  }, [isDocked, slotEl]);

  const isLive = mediaType === 'live';
  const isHls = isLive && streamType === 'hls';

  const activeServer = activeServers.find((s) => s.id === activeServerId);
  const showSpinner =
    !isHls && Boolean(source) && (playerLoading || (imdbLoading && activeServer?.usesImdb));
  const showSlowLoadingMessage = useDelayedLoadingMessage(
    showSpinner,
    `${activeServerId}:${source ?? ''}`,
  );

  // Refs and drag handlers must be declared before any early return (Rules of Hooks).
  const dragRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const isDesktop = viewport.width >= DESKTOP_BREAKPOINT;
  const desktopWidthPx = playerSize === 'small' ? SMALL_WIDTH : MEDIUM_WIDTH;

  const handlePointerDown = (e) => {
    if (!isDesktop || isDocked) return;
    if (e.target.closest('button') || e.target.closest('select')) return;
    dragRef.current = true;
    setIsDragging(true);
    const currentPos =
      position.x !== null && position.y !== null
        ? clampPosition(position.x, position.y, desktopWidthPx, viewport)
        : {
            x: viewport.width - desktopWidthPx - 16,
            y: viewport.height - (desktopWidthPx * (9 / 16) + MINI_HEADER_HEIGHT) - 16,
          };
    dragOffsetRef.current = {
      x: e.clientX - currentPos.x,
      y: e.clientY - currentPos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current) return;
    setPosition(
      clampPosition(
        e.clientX - dragOffsetRef.current.x,
        e.clientY - dragOffsetRef.current.y,
        desktopWidthPx,
        viewport,
      ),
    );
  };

  const handlePointerUp = (e) => {
    if (!dragRef.current) return;
    dragRef.current = false;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  if (!media) return null;

  const iframeTitle =
    customIframeTitle ||
    (isLive
      ? `${title || 'Channel'} player`
      : mediaType === 'tv'
        ? `${title || 'Series'} S${season} E${episode} player`
        : `${title || 'Movie'} player`);

  const displayTitle = isLive
    ? `Live · ${title || 'Channel'}`
    : mediaType === 'tv'
      ? `${title || 'Series'} · S${season} E${episode}`
      : title || 'Movie';

  const hasValidSlot = isDocked && slotRect && slotRect.width > 0 && slotRect.height > 0;
  const clampedPos =
    !isDocked && isDesktop && position.x !== null && position.y !== null
      ? clampPosition(position.x, position.y, desktopWidthPx, viewport)
      : null;

  const containerStyle = isDocked
    ? hasValidSlot
      ? {
          left: `${slotRect.left}px`,
          top: `${slotRect.top}px`,
          width: `${slotRect.width}px`,
          height: `${slotRect.height}px`,
          right: 'auto',
          bottom: 'auto',
        }
      : {
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
        }
    : clampedPos
      ? {
          left: `${clampedPos.x}px`,
          top: `${clampedPos.y}px`,
          bottom: 'auto',
          right: 'auto',
          width: `${desktopWidthPx}px`,
        }
      : {
          // Sit above the mobile BottomNav (h-14 = 3.5rem) on small screens.
          bottom: isDesktop ? '1rem' : '4rem',
          right: '1rem',
          left: 'auto',
          width: isDesktop ? `${desktopWidthPx}px` : 'calc(100% - 2rem)',
        };

  return (
    <div
      tabIndex={0}
      aria-live="polite"
      aria-label={`Video player: ${displayTitle}`}
      className={
        isDocked
          ? isLive
            ? 'fixed z-20 flex flex-col overflow-hidden rounded-lg bg-black'
            : 'fixed z-20 flex flex-col overflow-hidden bg-ink'
          : 'fixed z-[65] flex flex-col overflow-hidden rounded-lg bg-ink shadow-2xl ring-1 ring-ink-border'
      }
      style={containerStyle}
    >
      {/* Keep header / stage / resize handle in stable sibling slots so the
          player DOM node is never inserted, removed, or reparented on toggle. */}
      <div
        key="mini-header"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={
          isDocked
            ? 'hidden'
            : 'flex shrink-0 select-none items-center justify-between bg-ink-raised px-2.5 py-1.5 text-xs text-white cursor-grab active:cursor-grabbing'
        }
      >
        <span className="flex min-w-0 items-center gap-1.5 pr-2 font-medium">
          {isLive && (
            <span
              className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-brand-light"
              aria-hidden="true"
            />
          )}
          <span className="truncate">{displayTitle}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand();
            }}
            aria-label="Expand player"
            title="Expand player"
            className="rounded p-1 text-muted transition hover:bg-white/10 hover:text-white"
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
            className="rounded p-1 text-muted transition hover:bg-white/10 hover:text-white"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div
        key="player-stage"
        className={
          isDocked
            ? `relative min-h-0 w-full flex-1 ${isLive ? 'bg-black' : 'bg-ink'}`
            : `relative aspect-video w-full ${isLive ? 'bg-black' : 'bg-ink'}`
        }
      >
        {showSpinner && (
          <div
            role="status"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink/80"
          >
            <span
              className={
                isDocked
                  ? 'h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent'
                  : 'h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent'
              }
              aria-hidden="true"
            />
            <span className="sr-only">Loading player…</span>
            {showSlowLoadingMessage && (
              <p className="max-w-sm px-4 text-center text-xs text-muted md:text-sm">
                {SLOW_LOADING_MESSAGE}
              </p>
            )}
          </div>
        )}

        {isHls ? (
          <Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center bg-black">
                <span
                  className={
                    isDocked
                      ? 'h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent'
                      : 'h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent'
                  }
                  aria-hidden="true"
                />
                <span className="sr-only">Loading live player…</span>
              </div>
            }
          >
            <LiveHlsStage
              src={hlsSource}
              backHref={backHref || '/live'}
              isDocked={isDocked}
              isDragging={isDragging}
            />
          </Suspense>
        ) : source ? (
          <iframe
            key={source}
            src={source}
            title={iframeTitle}
            className={`absolute inset-0 block h-full w-full border-0 ${isDragging ? 'pointer-events-none' : ''}`}
            allow="autoplay; fullscreen; encrypted-media"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onLoad={() => setPlayerLoading(false)}
          />
        ) : (
          !showSpinner && (
            <div className="flex h-full items-center justify-center px-6">
              <div className="mx-auto max-w-xl text-center">
                <h1 className={isDocked ? 'text-2xl font-black text-white' : 'text-xs font-semibold text-muted'}>
                  Player unavailable
                </h1>
                {isDocked && (
                  <p className="mt-3 text-sm text-muted">
                    {isLive
                      ? 'The source for this channel could not be loaded. Try a different server.'
                      : 'The source for this title could not be loaded. Try a different server.'}
                  </p>
                )}
              </div>
            </div>
          )
        )}
      </div>

      <button
        key="mini-resize"
        type="button"
        className={
          isDocked
            ? 'hidden'
            : 'absolute bottom-0 left-0 z-20 hidden h-4 w-4 cursor-sw-resize items-end p-0.5 opacity-60 transition hover:opacity-100 md:flex'
        }
        title="Toggle size"
        onClick={() => setPlayerSize((prev) => (prev === 'small' ? 'medium' : 'small'))}
        aria-label="Toggle player size"
      >
        <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 text-muted" fill="currentColor">
          <path d="M9 1L1 9M9 5L5 9M9 9h0" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </div>
  );
}
