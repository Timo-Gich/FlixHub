import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MediaPlayer,
  MediaProvider,
} from '@vidstack/react';
import Hls from 'hls.js';
import {
  DefaultVideoLayout,
  defaultLayoutIcons,
} from '@vidstack/react/player/layouts/default';
import '@vidstack/react/player/styles/base.css';
import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import useAppBack from '../hooks/useAppBack';
import useDelayedLoadingMessage, { SLOW_LOADING_MESSAGE } from '../hooks/useDelayedLoadingMessage';
import ServerDropdown from './ServerDropdown';

const STARTUP_TIMEOUT_MS = 90000;
const STARTUP_RETRY_DELAYS_MS = [5000, 10000, 15000, 20000];
const STALL_RECOVERY_TIMEOUT_MS = 12000;

const HLS_CONFIG = {
  liveSyncDurationCount: 4,
  liveMaxLatencyDurationCount: 8,
  maxBufferLength: 30,
  maxMaxBufferLength: 60,
  backBufferLength: 30,
  initialLiveManifestSize: 1,
  lowLatencyMode: false,
  maxLiveSyncPlaybackRate: 1.5,
  enableWorker: true,
  fragLoadingMaxRetry: 6,
  manifestLoadingMaxRetry: 4,
};

export default function LiveVideoPlayer({
  channel,
  backHref,
  servers,
  defaultServerId,
  serverPreferenceKey,
  missing = false,
}) {
  const goBack = useAppBack();
  const [activeServerId, setActiveServerId] = useState(() => {
    const storedServerId = serverPreferenceKey
      ? localStorage.getItem(serverPreferenceKey)
      : null;
    return servers.some((server) => server.id === storedServerId)
      ? storedServerId
      : defaultServerId;
  });
  const [status, setStatus] = useState('loading');
  const [retryKey, setRetryKey] = useState(0);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [loadedIframeSrc, setLoadedIframeSrc] = useState(null);
  const [showDaddyLiveDisclaimer, setShowDaddyLiveDisclaimer] = useState(true);
  const startedRef = useRef(false);
  const startupRetryCountRef = useRef(0);
  const startupRetryTimerRef = useRef(null);
  const stallRecoveryTimerRef = useRef(null);
  const hlsRef = useRef(null);
  const activeServer = servers.find((server) => server.id === activeServerId) || servers[0];
  const playerSrc = channel && activeServer
    ? activeServer.urlBuilder(channel.id, channel)
    : '';
  const iframeLoading = Boolean(
    channel && activeServer?.type === 'iframe' && loadedIframeSrc !== playerSrc,
  );
  const showSlowLoadingMessage = useDelayedLoadingMessage(iframeLoading, playerSrc);

  useEffect(() => {
    if (!servers.some((server) => server.id === activeServerId)) {
      setActiveServerId(defaultServerId || servers[0]?.id);
    }
  }, [activeServerId, defaultServerId, servers]);

  useEffect(() => {
    if (serverPreferenceKey && servers.some((server) => server.id === activeServerId)) {
      localStorage.setItem(serverPreferenceKey, activeServerId);
    }
  }, [activeServerId, serverPreferenceKey, servers]);

  useEffect(() => {
    clearTimeout(startupRetryTimerRef.current);
    startupRetryTimerRef.current = null;
    if (activeServer?.type !== 'hls' || !playerSrc || !channel) {
      setStatus('loading');
      return undefined;
    }

    startedRef.current = false;
    startupRetryCountRef.current = 0;
    hlsRef.current = null;
    setStatus('loading');
    const timer = setTimeout(() => {
      if (!startedRef.current) setStatus('unavailable');
    }, STARTUP_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
      clearTimeout(startupRetryTimerRef.current);
      clearTimeout(stallRecoveryTimerRef.current);
      startupRetryTimerRef.current = null;
      stallRecoveryTimerRef.current = null;
      hlsRef.current = null;
    };
  }, [activeServer?.type, channel?.id, playerSrc, retryKey]);

  const clearStallRecovery = () => {
    clearTimeout(stallRecoveryTimerRef.current);
    stallRecoveryTimerRef.current = null;
  };

  const markActive = () => {
    startedRef.current = true;
    startupRetryCountRef.current = 0;
    clearTimeout(startupRetryTimerRef.current);
    startupRetryTimerRef.current = null;
    clearStallRecovery();
    setStatus('healthy');
  };

  const scheduleStallRecovery = () => {
    if (stallRecoveryTimerRef.current) return;
    setStatus('loading');
    stallRecoveryTimerRef.current = setTimeout(() => {
      stallRecoveryTimerRef.current = null;
      const hls = hlsRef.current;
      const media = hls?.media;
      if (!hls || !media || media.paused || media.readyState >= 3) return;
      hls.stopLoad();
      hls.startLoad(-1);
    }, STALL_RECOVERY_TIMEOUT_MS);
  };

  const scheduleStartupRetry = () => {
    if (startedRef.current || startupRetryTimerRef.current) return;
    const retryDelay = STARTUP_RETRY_DELAYS_MS[startupRetryCountRef.current];
    if (retryDelay === undefined) return;
    startupRetryCountRef.current += 1;
    startupRetryTimerRef.current = setTimeout(() => {
      startupRetryTimerRef.current = null;
      if (!startedRef.current) setStartupAttempt((attempt) => attempt + 1);
    }, retryDelay);
  };

  const onHlsInstance = (event) => {
    const hls = event.detail;
    if (!hls) return;
    hlsRef.current = hls;
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data?.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        hls.startLoad(-1);
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
      } else {
        retryStream();
      }
    });
  };

  const retryStream = () => {
    clearTimeout(startupRetryTimerRef.current);
    startupRetryTimerRef.current = null;
    clearStallRecovery();
    startupRetryCountRef.current = 0;
    startedRef.current = false;
    setStatus('loading');
    setRetryKey((key) => key + 1);
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-ink-border bg-ink-raised px-3 py-2.5 text-sm shadow-md">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex w-fit shrink-0 items-center gap-2 rounded-md bg-ink-raised px-3 py-1.5 font-semibold text-white ring-1 ring-ink-border transition hover:bg-brand"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor"
               strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back to Live TV
        </button>
        <span className="min-w-0 flex-1 truncate text-muted">Live · {channel?.name || 'Channel'}</span>
        <ServerDropdown
          servers={servers}
          activeServerId={activeServer?.id}
          onSelect={setActiveServerId}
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
        <div className="relative aspect-video overflow-hidden rounded-lg border border-ink-border bg-black">
          {missing && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="text-2xl font-black text-white">Channel not found</p>
              <p className="max-w-md text-sm text-muted">
                We couldn’t find that channel. It may have been removed from the live TV feed.
              </p>
              <Link to={backHref} className="rounded-md bg-brand px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark">
                Browse Live TV
              </Link>
            </div>
          )}

          {!channel && !missing && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent" aria-hidden="true" />
              <span className="sr-only">Loading channel…</span>
            </div>
          )}

          {channel && activeServer?.type === 'iframe' && (
            <>
              <iframe
                key={playerSrc}
                src={playerSrc}
                title={`${channel.name} player`}
                className="absolute inset-0 block h-full w-full border-0"
                allow="autoplay; fullscreen; encrypted-media"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
                onLoad={() => setLoadedIframeSrc(playerSrc)}
              />
              {loadedIframeSrc !== playerSrc && (
                <div
                  role="status"
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink/80"
                >
                  <span
                    className="h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent"
                    aria-hidden="true"
                  />
                  <span className="sr-only">Loading player…</span>
                  {showSlowLoadingMessage && (
                    <p className="max-w-sm px-6 text-center text-sm text-muted">
                      {SLOW_LOADING_MESSAGE}
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {channel && activeServer?.type === 'hls' && status === 'unavailable' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <p className="text-2xl font-black text-white">This channel is currently unavailable</p>
              <p className="max-w-md text-sm text-muted">
                Live streams go offline from time to time. Try again or come back in a moment.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={retryStream}
                  className="rounded-md bg-brand px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark"
                >
                  Try again
                </button>
                <Link
                  to={backHref}
                  className="rounded-md border border-ink-border bg-ink-raised px-6 py-2.5 text-sm font-semibold text-white transition hover:border-brand hover:bg-brand"
                >
                  Try Another Channel
                </Link>
              </div>
            </div>
          )}

          {channel && activeServer?.type === 'hls' && status !== 'unavailable' && playerSrc && (
            <MediaPlayer
              key={`${playerSrc}#retry-${retryKey}#attempt-${startupAttempt}`}
              src={playerSrc}
              playsInline
              autoPlay
              onCanPlay={markActive}
              onPlaying={markActive}
              onTimeUpdate={markActive}
              onError={scheduleStartupRetry}
              onStalled={scheduleStallRecovery}
              onWaiting={scheduleStallRecovery}
              onHlsInstance={onHlsInstance}
            >
              <MediaProvider library={Hls} config={HLS_CONFIG} />
              <DefaultVideoLayout icons={defaultLayoutIcons} noScrubber={false} />
            </MediaPlayer>
          )}

          {channel && activeServer?.type === 'hls' && status === 'loading' && playerSrc && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent" aria-hidden="true" />
              <span className="sr-only">Connecting to live stream…</span>
            </div>
          )}

          {channel && activeServer?.type === 'hls' && !playerSrc && (
            <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-muted">
              No HLS stream is configured for this channel.
            </div>
          )}
        </div>
      </div>
    </>
  );
}
