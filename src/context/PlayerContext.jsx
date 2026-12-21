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

function getMediaKey(item) {
  if (!item) return null;
  return [
    String(item.mediaId ?? ''),
    String(item.mediaType ?? ''),
    String(item.season ?? ''),
    String(item.episode ?? ''),
    String(Boolean(item.rawId)),
  ].join('|');
}

function getWatchPath(media) {
  if (!media) return '/';
  if (media.rawId) return `/watch/imdb/${media.mediaId}`;
  if (media.mediaType === 'tv') {
    return `/watch/tv/${media.mediaId}/${media.season}/${media.episode}`;
  }
  return `/watch/${media.mediaId}`;
}

export function PlayerProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  // media state: { mediaId, mediaType ('movie'|'tv'), season, episode, rawId, servers, title, poster, iframeTitle }
  const [media, setMedia] = useState(null);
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

  // Single source of truth for the active embed server and iframe URL so
  // VideoPlayer's dropdown and GlobalPlayer's persistent iframe stay in sync.
  const {
    servers,
    activeServerId,
    selectServer,
    source,
    imdbLoading,
  } = useEmbedServer({
    type: media?.mediaType,
    id: media?.mediaId,
    season: media?.season,
    episode: media?.episode,
    servers: media?.servers,
    validateId: !media?.rawId,
  });

  // Match strictly /watch or /watch/* so routes like /watch-later and /watchlist
  // do not get mistaken for active watch pages.
  const isWatchRoute = isWatchPathname(location.pathname);

  // Automatically minimize before paint when leaving a watch route while media is active.
  const prevIsWatchRef = useRef(isWatchRoute);
  useLayoutEffect(() => {
    const wasWatch = prevIsWatchRef.current;
    prevIsWatchRef.current = isWatchRoute;

    if (media && wasWatch && !isWatchRoute) {
      setIsMinimized(true);
    }
  }, [isWatchRoute, media]);

  const registerSlot = useCallback((el) => {
    setSlotEl((prev) => (prev === el ? prev : el));
  }, []);

  const clearSlot = useCallback((el) => {
    setSlotEl((prev) => (prev === el ? null : prev));
  }, []);

  const startPlayback = useCallback((newMedia) => {
    if (!newMedia) return;
    setMedia((prev) => {
      const prevKey = getMediaKey(prev);
      const nextKey = getMediaKey(newMedia);
      if (prev && prevKey === nextKey) {
        const nextTitle = newMedia.title ?? prev.title;
        const nextPoster = newMedia.poster ?? prev.poster;
        const nextIframeTitle = newMedia.iframeTitle ?? prev.iframeTitle;
        const nextServers = newMedia.servers ?? prev.servers;
        if (
          nextTitle === prev.title &&
          nextPoster === prev.poster &&
          nextIframeTitle === prev.iframeTitle &&
          nextServers === prev.servers
        ) {
          return prev;
        }
        return {
          ...prev,
          title: nextTitle,
          poster: nextPoster,
          iframeTitle: nextIframeTitle,
          servers: nextServers,
        };
      }
      return { ...newMedia };
    });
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
      if (
        nextTitle === prev.title &&
        nextPoster === prev.poster &&
        nextIframeTitle === prev.iframeTitle
      ) {
        return prev;
      }
      return {
        ...prev,
        title: nextTitle,
        poster: nextPoster,
        iframeTitle: nextIframeTitle,
      };
    });
  }, []);

  const closePlayer = useCallback(() => {
    setMedia(null);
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
      if (e.key === 'Escape' && media && !isMinimized && isWatchRoute) {
        setIsMinimized(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [media, isMinimized, isWatchRoute]);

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
        source,
        imdbLoading,
        startPlayback,
        updateMediaMeta,
        closePlayer,
        toggleExpand,
        isWatchRoute,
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
