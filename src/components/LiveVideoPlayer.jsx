import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import useAppBack from '../hooks/useAppBack';
import { usePlayer } from '../context/PlayerContext';
import ServerDropdown from './ServerDropdown';

/**
 * Shared Live TV player chrome with a server dropdown and layout slot.
 *
 * The actual player (iframe for DaddyLive or lazy Vidstack/HLS for IPTV) is
 * owned by GlobalPlayer (mounted above <Routes>) so playback continues in the
 * mini-player when the user navigates away without reloading or dropping audio.
 */
export default function LiveVideoPlayer({
  channel,
  backHref,
  liveSource,
  servers = [],
  defaultServerId,
  serverPreferenceKey,
  missing = false,
}) {
  const goBack = useAppBack();
  const slotRef = useRef(null);
  const [showDaddyLiveDisclaimer, setShowDaddyLiveDisclaimer] = useState(true);
  const {
    media,
    isMinimized,
    setIsMinimized,
    registerSlot,
    clearSlot,
    servers: playerServers,
    activeServerId: playerActiveServerId,
    selectServer,
    startPlayback,
    updateMediaMeta,
    getMediaKey,
  } = usePlayer();

  const resolvedLiveSource =
    liveSource || (backHref?.startsWith('/live/daddylive') ? 'daddylive' : 'iptv');

  const isPlayable = Boolean(channel) && !missing;
  const mediaDescriptor = isPlayable
    ? {
        mediaId: channel.id,
        mediaType: 'live',
        liveSource: resolvedLiveSource,
      }
    : null;
  const isThisMediaActive = Boolean(
    media && mediaDescriptor && getMediaKey(media) === getMediaKey(mediaDescriptor),
  );

  const metaRef = useRef({
    channel,
    servers,
    defaultServerId,
    serverPreferenceKey,
    backHref,
  });
  metaRef.current = {
    channel,
    servers,
    defaultServerId,
    serverPreferenceKey,
    backHref,
  };

  useEffect(() => {
    if (!isPlayable || !channel) return;
    const {
      servers: currentServers,
      defaultServerId: currentDefaultServerId,
      serverPreferenceKey: currentPrefKey,
      backHref: currentBackHref,
    } = metaRef.current;
    startPlayback({
      mediaId: channel.id,
      mediaType: 'live',
      liveSource: resolvedLiveSource,
      channel,
      servers: currentServers,
      defaultServerId: currentDefaultServerId,
      serverPreferenceKey: currentPrefKey,
      backHref: currentBackHref,
      title: channel.name,
      poster: channel.logo || null,
      iframeTitle: `${channel.name} player`,
    });
  }, [isPlayable, channel?.id, resolvedLiveSource, startPlayback]);

  useEffect(() => {
    if (!isPlayable || !channel) return;
    updateMediaMeta({
      mediaId: channel.id,
      mediaType: 'live',
      liveSource: resolvedLiveSource,
      channel,
      title: channel.name,
      poster: channel.logo || null,
      iframeTitle: `${channel.name} player`,
    });
  }, [isPlayable, channel, resolvedLiveSource, updateMediaMeta]);

  useLayoutEffect(() => {
    const el = slotRef.current;
    if (!isPlayable || !el) return undefined;
    registerSlot(el);
    return () => {
      clearSlot(el);
    };
  }, [isPlayable, registerSlot, clearSlot]);

  const dropdownServers = isThisMediaActive ? playerServers : servers;
  const activeServerId = isThisMediaActive
    ? playerActiveServerId
    : (defaultServerId || servers[0]?.id);
  const activeServer =
    dropdownServers.find((server) => server.id === activeServerId) || dropdownServers[0];

  const handleResume = () => {
    if (!isPlayable || !channel) return;
    startPlayback({
      mediaId: channel.id,
      mediaType: 'live',
      liveSource: resolvedLiveSource,
      channel,
      servers,
      defaultServerId,
      serverPreferenceKey,
      backHref,
      title: channel.name,
      poster: channel.logo || null,
      iframeTitle: `${channel.name} player`,
    });
  };

  return (
    <>
      <div className="relative z-40 flex items-center gap-3 border-b border-ink-border bg-ink-raised px-3 py-2.5 text-sm shadow-md">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex w-fit shrink-0 items-center gap-2 rounded-md bg-ink-raised px-3 py-1.5 font-semibold text-white ring-1 ring-ink-border transition hover:bg-brand"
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
          Back to Live TV
        </button>
        <span className="min-w-0 flex-1 truncate text-muted">
          Live · {channel?.name || 'Channel'}
        </span>
        <ServerDropdown
          servers={dropdownServers}
          activeServerId={activeServer?.id}
          onSelect={isThisMediaActive ? selectServer : () => {}}
        />
      </div>

      <div className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-8">
        {channel &&
          activeServer?.type === 'iframe' &&
          activeServer.provider === 'DaddyLive' &&
          showDaddyLiveDisclaimer && (
            <div
              role="note"
              className="mb-3 flex items-center justify-between gap-3 rounded-md border border-ink-border bg-ink-raised px-4 py-3 text-sm text-muted"
            >
              <p>If the default server isn’t working, select another server from the menu above.</p>
              <button
                type="button"
                onClick={() => setShowDaddyLiveDisclaimer(false)}
                aria-label="Dismiss server guidance"
                className="shrink-0 rounded p-1 text-muted transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
            </div>
          )}
        {/* Player layout slot (GlobalPlayer docks its persistent player here) */}
        <div
          ref={slotRef}
          className="relative aspect-video overflow-hidden rounded-lg border border-ink-border bg-black"
        >
          {missing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="text-2xl font-black text-white">Channel not found</p>
              <p className="max-w-md text-sm text-muted">
                We couldn’t find that channel. It may have been removed from the live TV feed.
              </p>
              <Link
                to={backHref}
                className="rounded-md bg-brand px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Browse Live TV
              </Link>
            </div>
          )}

          {!channel && !missing && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span
                className="h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent"
                aria-hidden="true"
              />
              <span className="sr-only">Loading channel…</span>
            </div>
          )}

          {isPlayable && !media && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <h1 className="text-2xl font-black text-white">Player closed</h1>
              <button
                type="button"
                onClick={handleResume}
                className="inline-flex items-center rounded-md bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Resume playback
              </button>
            </div>
          )}

          {isPlayable && isThisMediaActive && isMinimized && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <h1 className="text-2xl font-black text-white">Playing in mini-player</h1>
              <button
                type="button"
                onClick={() => setIsMinimized(false)}
                className="inline-flex items-center rounded-md bg-brand px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
              >
                Restore player
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
