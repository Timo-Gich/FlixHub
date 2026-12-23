import {
  createContext,
  useContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import useEmbedServer from '../hooks/useEmbedServer';

const PlayerContext = createContext(null);

const STORAGE_KEY_POS = 'flixhub.miniPlayerPosition';
const DEFAULT_POS = { x: null, y: null }; // null means default bottom-right CSS offset

function isWatchPathname(pathname) {
  return pathname === '/watch' || pathname.startsWith('/watch/');
}

function isDaddyLivePlayerPathname(pathname) {
  const clean = pathname.replace(/\/+$/, '');
  return clean.startsWith('/live/daddylive/');
}

function isIptvPlayerPathname(pathname) {
  const clean = pathname.replace(/\/+$/, '');
  if (clean === '/live' || clean === '/live/daddylive' || clean.startsWith('/live/daddylive/')) {
    return false;
  }
  return clean.startsWith('/live/');
}

function isRouteForMedia(pathname, media) {
  if (!media) return false;
  if (media.mediaType === 'live') {
    return media.liveSource === 'daddylive'
      ? isDaddyLivePlayerPathname(pathname)
      : isIptvPlayerPathname(pathname);
  }
  return isWatchPathname(pathname);
}

function readPreferredLiveServer(servers, defaultServerId, serverPreferenceKey) {
  if (!Array.isArray(servers) || servers.length === 0) return null;
  try {
    const storedServerId = serverPreferenceKey
      ? localStorage.getItem(serverPreferenceKey)
      : null;
    if (storedServerId && servers.some((server) => server.id === storedServerId)) {
      return storedServerId;
    }
  } catch {
    /* ignore storage errors */
  }
  if (defaultServerId && servers.some((server) => server.id === defaultServerId)) {
    return defaultServerId;
  }
  return servers[0]?.id ?? null;
}

function getMediaKey(item) {
  if (!item) return null;
  return [
    String(item.mediaId ?? ''),
    String(item.mediaType ?? ''),
    String(item.liveSource ?? ''),
    String(item.season ?? ''),
    String(item.episode ?? ''),
    String(Boolean(item.rawId)),
  ].join('|');
}

function getWatchPath(media) {
  if (!media) return '/';
  if (media.mediaType === 'live') {
    if (media.liveSource === 'daddylive') {
      return `/live/daddylive/${encodeURIComponent(media.mediaId)}`;
    }
    return `/live/${encodeURIComponent(media.mediaId)}`;
  }
  if (media.rawId) return `/watch/imdb/${media.mediaId}`;
  if (media.mediaType === 'tv') {
    return `/watch/tv/${media.mediaId}/${media.season}/${media.episode}`;
  }
  return `/watch/${media.mediaId}`;
}

export function PlayerProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  // media state:
  // - movie/tv/imdb: { mediaId, mediaType ('movie'|'tv'), season, episode, rawId, servers, title, poster, iframeTitle }
  // - live: { mediaId, mediaType ('live'), liveSource ('iptv'|'daddylive'), channel, servers, defaultServerId, serverPreferenceKey, backHref, title, poster, iframeTitle }
  const [media, setMedia] = useState(null);
  const [liveServerId, setLiveServerId] = useState(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [playerSize, setPlayerSize] = useState('medium'); // 'small' | 'medium'
  const [slotEl, setSlotEl] = useState(null);
  const [position, setPosition] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_POS);
      if (!saved) return DEFAULT_POS;
      const parsed = JSON.parse(saved);
      if (
        parsed &&
        (parsed.x === null || typeof parsed.x === 'number') &&
        (parsed.y === null || typeof parsed.y === 'number')
      ) {
        return { x: parsed.x, y: parsed.y };
      }
      return DEFAULT_POS;
    } catch {
      return DEFAULT_POS;
    }
  });

  const isLive = media?.mediaType === 'live';

  // Single source of truth for movie/TV/IMDb embed servers so VideoPlayer's
  // dropdown and GlobalPlayer's persistent iframe stay in sync.
  const {
    servers: embedServers,
    activeServerId: embedActiveServerId,
    selectServer: selectEmbedServer,
    source: embedSource,
    imdbLoading: embedImdbLoading,
  } = useEmbedServer({
    type: isLive ? undefined : media?.mediaType,
    id: isLive ? undefined : media?.mediaId,
    season: isLive ? undefined : media?.season,
    episode: isLive ? undefined : media?.episode,
    servers: isLive ? undefined : media?.servers,
    validateId: isLive ? true : !media?.rawId,
  });

  const liveServers = isLive ? (media?.servers || []) : [];
  const activeLiveServer = isLive
    ? (liveServers.find((server) => server.id === liveServerId) || liveServers[0] || null)
    : null;
  const liveSourceUrl = isLive && activeLiveServer
    ? activeLiveServer.urlBuilder(media?.channel?.id ?? media?.mediaId, media?.channel)
    : null;

  const selectLiveServer = useCallback((serverId) => {
    if (!media || media.mediaType !== 'live') return;
    const list = media.servers || [];
    if (!list.some((server) => server.id === serverId)) return;
    setLiveServerId(serverId);
    if (media.serverPreferenceKey) {
      try {
        localStorage.setItem(media.serverPreferenceKey, serverId);
      } catch {
        /* ignore storage errors */
      }
    }
  }, [media]);

  const servers = isLive ? liveServers : embedServers;
  const activeServerId = isLive ? (activeLiveServer?.id ?? null) : embedActiveServerId;
  const selectServer = isLive ? selectLiveServer : selectEmbedServer;
  const streamType = isLive ? (activeLiveServer?.type || 'hls') : 'iframe';
  const source = isLive
    ? (streamType === 'iframe' ? liveSourceUrl : null)
    : embedSource;
  const hlsSource = isLive && streamType === 'hls' ? liveSourceUrl : null;
  const imdbLoading = isLive ? false : embedImdbLoading;

  // Match strictly /watch or /watch/* for VOD and /live/:id or /live/daddylive/:id for Live TV
  // so browse routes like /watch-later, /watchlist, /live, and /live/daddylive are excluded.
  const isWatchRoute = isWatchPathname(location.pathname);
  const isMediaRoute = isRouteForMedia(location.pathname, media);

  // Automatically minimize before paint when leaving the active media's player route.
  const prevIsMediaRouteRef = useRef(isMediaRoute);
  useLayoutEffect(() => {
    const wasMediaRoute = prevIsMediaRouteRef.current;
    prevIsMediaRouteRef.current = isMediaRoute;

    if (media && wasMediaRoute && !isMediaRoute) {
      setIsMinimized(true);
    }
  }, [isMediaRoute, media]);

  const registerSlot = useCallback((el) => {
    setSlotEl((prev) => (prev === el ? prev : el));
  }, []);

  const clearSlot = useCallback((el) => {
    setSlotEl((prev) => (prev === el ? null : prev));
  }, []);

  const mediaRef = useRef(media);
  mediaRef.current = media;

  const startPlayback = useCallback((newMedia) => {
    if (!newMedia) return;
    const prevMedia = mediaRef.current;
    const prevKey = getMediaKey(prevMedia);
    const nextKey = getMediaKey(newMedia);

    if (prevMedia && prevKey === nextKey) {
      const nextTitle = newMedia.title ?? prevMedia.title;
      const nextPoster = newMedia.poster ?? prevMedia.poster;
      const nextIframeTitle = newMedia.iframeTitle ?? prevMedia.iframeTitle;
      const nextServers = newMedia.servers ?? prevMedia.servers;
      const nextChannel = newMedia.channel ?? prevMedia.channel;
      const nextDefaultServerId = newMedia.defaultServerId ?? prevMedia.defaultServerId;
      const nextServerPreferenceKey =
        newMedia.serverPreferenceKey ?? prevMedia.serverPreferenceKey;
      const nextBackHref = newMedia.backHref ?? prevMedia.backHref;
      const nextLiveSource = newMedia.liveSource ?? prevMedia.liveSource;
      if (
        nextTitle !== prevMedia.title ||
        nextPoster !== prevMedia.poster ||
        nextIframeTitle !== prevMedia.iframeTitle ||
        nextServers !== prevMedia.servers ||
        nextChannel !== prevMedia.channel ||
        nextDefaultServerId !== prevMedia.defaultServerId ||
        nextServerPreferenceKey !== prevMedia.serverPreferenceKey ||
        nextBackHref !== prevMedia.backHref ||
        nextLiveSource !== prevMedia.liveSource
      ) {
        const merged = {
          ...prevMedia,
          title: nextTitle,
          poster: nextPoster,
          iframeTitle: nextIframeTitle,
          servers: nextServers,
          channel: nextChannel,
          defaultServerId: nextDefaultServerId,
          serverPreferenceKey: nextServerPreferenceKey,
          backHref: nextBackHref,
          liveSource: nextLiveSource,
        };
        mediaRef.current = merged;
        setMedia(merged);
      }
      setIsMinimized(false);
      return;
    }

    if (newMedia.mediaType === 'live') {
      setLiveServerId(
        readPreferredLiveServer(
          newMedia.servers,
          newMedia.defaultServerId,
          newMedia.serverPreferenceKey,
        ),
      );
    } else {
      setLiveServerId(null);
    }
    const next = { ...newMedia };
    mediaRef.current = next;
    setMedia(next);
    setIsMinimized(false);
  }, []);

  const updateMediaMeta = useCallback((patch) => {
    if (!patch) return;
    setMedia((prev) => {
      if (!prev) return prev;
      if (getMediaKey(prev) !== getMediaKey(patch)) return prev;
      const nextTitle = patch.title !== undefined ? patch.title : prev.title;
      const nextPoster = patch.poster !== undefined ? patch.poster : prev.poster;
      const nextIframeTitle =
        patch.iframeTitle !== undefined ? patch.iframeTitle : prev.iframeTitle;
      const nextChannel = patch.channel !== undefined ? patch.channel : prev.channel;
      if (
        nextTitle === prev.title &&
        nextPoster === prev.poster &&
        nextIframeTitle === prev.iframeTitle &&
        nextChannel === prev.channel
      ) {
        return prev;
      }
      return {
        ...prev,
        title: nextTitle,
        poster: nextPoster,
        iframeTitle: nextIframeTitle,
        channel: nextChannel,
      };
    });
  }, []);

  const closePlayer = useCallback(() => {
    mediaRef.current = null;
    setMedia(null);
    setLiveServerId(null);
    setIsMinimized(false);
  }, []);

  const toggleExpand = useCallback(() => {
    if (isMinimized) {
      setIsMinimized(false);
      if (media) {
        const targetPath = getWatchPath(media);
        if (location.pathname !== targetPath) {
          navigate(targetPath);
        }
      }
    } else {
      setIsMinimized(true);
    }
  }, [isMinimized, media, location.pathname, navigate]);

  // Persist position
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_POS, JSON.stringify(position));
    } catch {
      /* ignore */
    }
  }, [position]);

  // Escape key minimizes full-size player
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && media && !isMinimized && isMediaRoute) {
        setIsMinimized(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [media, isMinimized, isMediaRoute]);

  return (
    <PlayerContext.Provider
      value={{
        media,
        isMinimized,
        setIsMinimized,
        playerSize,
        setPlayerSize,
        position,
        setPosition,
        slotEl,
        registerSlot,
        clearSlot,
        servers,
        activeServerId,
        selectServer,
        streamType,
        source,
        hlsSource,
        imdbLoading,
        startPlayback,
        updateMediaMeta,
        closePlayer,
        toggleExpand,
        isWatchRoute,
        isMediaRoute,
        getMediaKey,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return context;
}
