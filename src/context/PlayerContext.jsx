import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getServer } from '../services/servers';

const PlayerContext = createContext(null);

const STORAGE_KEY_POS = 'flixhub.miniPlayerPosition';
const DEFAULT_POS = { x: null, y: null }; // null means default CSS bottom-4 right-4

export function PlayerProvider({ children }) {
  const location = useLocation();
  const navigate = useNavigate();

  // media state: { mediaId, mediaType ('movie'|'tv'), season, episode, serverId, title, poster }
  const [media, setMedia] = useState(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [playerSize, setPlayerSize] = useState('medium'); // 'small' (w-64) or 'medium' (w-80)
  const [position, setPosition] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_POS);
      return saved ? JSON.parse(saved) : DEFAULT_POS;
    } catch {
      return DEFAULT_POS;
    }
  });

  // Track if we are on a watch page route
  const isWatchRoute = location.pathname.startsWith('/watch');

  // Automatically minimize when navigating away from watch routes if media is playing
  const prevIsWatchRef = useRef(isWatchRoute);
  useEffect(() => {
    const wasWatch = prevIsWatchRef.current;
    prevIsWatchRef.current = isWatchRoute;

    if (media && wasWatch && !isWatchRoute) {
      setIsMinimized(true);
    }
  }, [isWatchRoute, media]);

  // Expand when navigating back to watch route if we have media
  useEffect(() => {
    if (media && isWatchRoute) {
      setIsMinimized(false);
    }
  }, [isWatchRoute, media]);

  const startPlayback = useCallback((newMedia) => {
    setMedia((prev) => {
      if (!newMedia) return prev;
      const prevKey = prev
        ? [
            String(prev.mediaId ?? ''),
            String(prev.mediaType ?? ''),
            String(prev.season ?? ''),
            String(prev.episode ?? ''),
            String(prev.serverId ?? ''),
          ].join('|')
        : null;
      const nextKey = [
        String(newMedia.mediaId ?? ''),
        String(newMedia.mediaType ?? ''),
        String(newMedia.season ?? ''),
        String(newMedia.episode ?? ''),
        String(newMedia.serverId ?? 'server1'),
      ].join('|');

      if (prev && prevKey === nextKey) {
        return prev;
      }
      return {
        serverId: 'server1',
        ...newMedia,
      };
    });
    setIsMinimized(false);
  }, []);

  const changeServer = useCallback((serverId) => {
    setMedia((prev) => (prev ? { ...prev, serverId } : null));
  }, []);

  const closePlayer = useCallback(() => {
    setMedia(null);
    setIsMinimized(false);
  }, []);

  const toggleExpand = useCallback(() => {
    if (isMinimized) {
      setIsMinimized(false);
      if (media) {
        if (media.mediaType === 'tv') {
          navigate(`/watch/tv/${media.mediaId}/${media.season}/${media.episode}`);
        } else {
          navigate(`/watch/${media.mediaId}`);
        }
      }
    } else {
      setIsMinimized(true);
    }
  }, [isMinimized, media, navigate]);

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
        startPlayback,
        changeServer,
        closePlayer,
        toggleExpand,
        isWatchRoute,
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
