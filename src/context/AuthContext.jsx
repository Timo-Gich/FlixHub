import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabase, isSupabaseConfigured } from '../services/supabaseClient';
import { fetchProfileAvatar } from '../services/avatarService';
import { clearLibraryCache } from '../services/libraryService';
import { isAuthError } from '../services/authService';
import { queryClient } from '../services/queryClient';

const AuthContext = createContext({
  user: null,
  session: null,
  loading: true,
  configured: false,
  isGuest: true,
  sessionExpired: false,
  refresh: async () => {},
  invalidateSession: async () => {},
  avatar: null,
  avatarLoading: false,
  refreshAvatar: async () => {},
  updateAvatar: () => {},
});

export function AuthProvider({ children }) {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  const [loading, setLoading] = useState(() => configured);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [avatar, setAvatar] = useState(null);
  const [avatarLoading, setAvatarLoading] = useState(() => configured);

  const applySession = useCallback((nextSession) => {
    const previousUserId = sessionRef.current?.user?.id;
    const nextUserId = nextSession?.user?.id;
    if (previousUserId !== nextUserId) {
      if (previousUserId) {
        clearLibraryCache();
        queryClient.clear();
      }
      setAvatar(null);
      setAvatarLoading(Boolean(nextUserId));
    } else if (!nextUserId) {
      setAvatarLoading(false);
    }
    sessionRef.current = nextSession;
    setSession(nextSession);
    if (nextUserId) setSessionExpired(false);
  }, []);

  const invalidateSession = useCallback(async (expectedUserId) => {
    const currentUserId = sessionRef.current?.user?.id;
    if (expectedUserId && currentUserId && currentUserId !== expectedUserId) return;
    if (!currentUserId && !expectedUserId) return;
    setSessionExpired(true);
    const sb = getSupabase();
    if (sb && currentUserId) {
      try {
        const { error } = await sb.auth.signOut({ scope: 'local' });
        if (error) console.error('[auth] failed to clear expired local session', error);
      } catch (error) {
        console.error('[auth] failed to clear expired local session', error);
      }
    }
    if (sessionRef.current?.user?.id === currentUserId) applySession(null);
  }, [applySession]);

  const refreshAvatar = useCallback(async (userId) => {
    const id = userId ?? session?.user?.id;
    if (!id) { setAvatar(null); return null; }
    try {
      const url = await fetchProfileAvatar(id);
      setAvatar(url);
      setAvatarLoading(false);
      return url;
    } catch (error) {
      if (isAuthError(error)) await invalidateSession(id);
      else console.error('[auth] failed to refresh profile avatar', error);
      setAvatarLoading(false);
      return null;
    }
  }, [session?.user?.id, invalidateSession]);

  const updateAvatar = useCallback((url) => {
    setAvatar(url);
    setAvatarLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    applySession(data.session ?? null);
  }, [applySession]);

  useEffect(() => {
    if (!session?.user?.id) {
      setAvatar(null);
      setAvatarLoading(false);
      return;
    }
    let cancelled = false;
    fetchProfileAvatar(session.user.id).then((url) => {
      if (!cancelled && sessionRef.current?.user?.id === session.user.id) {
        setAvatar(url);
        setAvatarLoading(false);
      }
    }).catch((error) => {
      if (cancelled) return;
      if (isAuthError(error)) invalidateSession(session.user.id);
      else console.error('[auth] failed to load profile avatar', error);
      setAvatarLoading(false);
    });
    return () => { cancelled = true; };
  }, [session?.user?.id, invalidateSession]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) {
      setLoading(false);
      return;
    }
    let mounted = true;
    let authEventReceived = false;
    (async () => {
      const { data } = await sb.auth.getSession();
      if (mounted && !authEventReceived) {
        applySession(data.session ?? null);
        setLoading(false);
      }
    })();
    const { data: sub } = sb.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT') clearLibraryCache();
      authEventReceived = true;
      applySession(next ?? null);
      setLoading(false);
    });
    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe();
    };
  }, [applySession]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return undefined;
    let lastRefreshAt = 0;
    let refreshing = false;
    const checkSession = async () => {
      const currentSession = sessionRef.current;
      if (!currentSession?.refresh_token || refreshing || Date.now() - lastRefreshAt < 30000) return;
      lastRefreshAt = Date.now();
      refreshing = true;
      try {
        const { data, error } = await sb.auth.refreshSession();
        if (error) {
          if (isAuthError(error)) await invalidateSession(currentSession.user?.id);
          else console.warn('[auth] background session refresh failed', error);
          return;
        }
        if (data.session && sessionRef.current?.user?.id === currentSession.user?.id) {
          applySession(data.session);
        } else if (!data.session && sessionRef.current?.user?.id === currentSession.user?.id) {
          await invalidateSession(currentSession.user?.id);
        }
      } catch (error) {
        console.warn('[auth] background session refresh failed', error);
      } finally {
        refreshing = false;
      }
    };
    const onFocus = () => { checkSession(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkSession();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [applySession, invalidateSession]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      configured,
      isGuest: !session?.user,
      sessionExpired,
      refresh,
      invalidateSession,
      avatar,
      avatarLoading,
      refreshAvatar,
      updateAvatar,
    }),
    [session, loading, configured, sessionExpired, refresh, invalidateSession, avatar, avatarLoading, refreshAvatar, updateAvatar],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
