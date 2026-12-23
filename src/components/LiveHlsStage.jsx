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

/**
 * Persistent Vidstack + hls.js live stream stage, lazy-loaded by GlobalPlayer
 * only when an HLS live TV channel is active so Vidstack stays out of the
 * initial bundle for movies/series routes.
 */
export default function LiveHlsStage({
  src,
  backHref = '/live',
  isDocked = false,
  isDragging = false,
}) {
  const [status, setStatus] = useState('loading');
  const [retryKey, setRetryKey] = useState(0);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const startedRef = useRef(false);
  const startupRetryCountRef = useRef(0);
  const startupRetryTimerRef = useRef(null);
  const stallRecoveryTimerRef = useRef(null);
  const hlsRef = useRef(null);

  useEffect(() => {
    clearTimeout(startupRetryTimerRef.current);
    startupRetryTimerRef.current = null;
    if (!src) {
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
  }, [src, retryKey]);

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

  const retryStream = () => {
    clearTimeout(startupRetryTimerRef.current);
    startupRetryTimerRef.current = null;
    clearStallRecovery();
    startupRetryCountRef.current = 0;
    startedRef.current = false;
    setStatus('loading');
    setRetryKey((key) => key + 1);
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

  if (!src) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-xs text-muted sm:text-sm">
        No HLS stream is configured for this channel.
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black px-4 text-center sm:gap-4 sm:px-6">
        <p className={isDocked ? 'text-2xl font-black text-white' : 'text-sm font-bold text-white'}>
          This channel is currently unavailable
        </p>
        {isDocked && (
          <p className="max-w-md text-sm text-muted">
            Live streams go offline from time to time. Try again or come back in a moment.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={retryStream}
            className={
              isDocked
                ? 'rounded-md bg-brand px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-dark'
                : 'rounded-md bg-brand px-3 py-1.5 text-xs font-bold text-white transition hover:bg-brand-dark'
            }
          >
            Try again
          </button>
          {isDocked && (
            <Link
              to={backHref}
              className="rounded-md border border-ink-border bg-ink-raised px-6 py-2.5 text-sm font-semibold text-white transition hover:border-brand hover:bg-brand"
            >
              Try Another Channel
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`absolute inset-0 bg-black ${isDragging ? 'pointer-events-none' : ''}`}>
      <MediaPlayer
        key={`${src}#retry-${retryKey}#attempt-${startupAttempt}`}
        src={src}
        playsInline
        autoPlay
        className="h-full w-full"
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

      {status === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            className={
              isDocked
                ? 'h-10 w-10 animate-spin rounded-full border-4 border-brand border-t-transparent'
                : 'h-8 w-8 animate-spin rounded-full border-4 border-brand border-t-transparent'
            }
            aria-hidden="true"
          />
          <span className="sr-only">Connecting to live stream…</span>
        </div>
      )}
    </div>
  );
}
