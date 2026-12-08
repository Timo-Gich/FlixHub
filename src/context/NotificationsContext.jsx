import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { isAuthError } from '../services/authService';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  enablePushNotifications,
  fetchNotificationSettings,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removePushSubscription,
  saveNotificationSettings,
  sendPushNotification,
  subscribeToNotifications,
} from '../services/notificationService';
import Toast from '../components/Toast';

const NotificationsContext = createContext(null);

export function NotificationsProvider({ children }) {
  const { user, session, invalidateSession } = useAuth();
  const userId = user?.id ?? null;
  const [notifications, setNotifications] = useState([]);
  const notificationsRef = useRef(notifications);
  const [settings, setSettings] = useState(DEFAULT_NOTIFICATION_SETTINGS);
  const [toast, setToast] = useState(null);
  const [error, setError] = useState('');
  const [notificationActionError, setNotificationActionError] = useState('');
  const [ready, setReady] = useState(false);
  const toastTimer = useRef(null);
  const settingsRef = useRef(settings);
  const seenNotificationIds = useRef(new Set());
  const recentToastTags = useRef(new Set());
  settingsRef.current = settings;

  const updateNotifications = useCallback((update) => {
    const next = typeof update === 'function' ? update(notificationsRef.current) : update;
    notificationsRef.current = next;
    setNotifications(next);
  }, []);

  const showToast = useCallback((notification) => {
    if (!userId) return;
    if (settingsRef.current.notifications_enabled && settingsRef.current.in_app_enabled) {
      const tag = notification.payload?.tag || notification.dedupe_key;
      if (tag && recentToastTags.current.has(tag)) return;
      if (tag) {
        recentToastTags.current.add(tag);
        setTimeout(() => recentToastTags.current.delete(tag), 15000);
      }
      setToast(notification);
      clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(null), 6500);
    }
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    seenNotificationIds.current.clear();
    updateNotifications([]);
    setSettings(DEFAULT_NOTIFICATION_SETTINGS);
    setReady(false);
    setError('');
    setNotificationActionError('');
    (async () => {
      try {
        const [items, preferences] = await Promise.all([
          fetchNotifications(userId),
          fetchNotificationSettings(userId),
        ]);
        if (cancelled) return;
        updateNotifications(items);
        setSettings(preferences);
        items.forEach((item) => seenNotificationIds.current.add(item.id));
      } catch (loadError) {
        if (cancelled) return;
        if (isAuthError(loadError)) {
          await invalidateSession(userId);
          return;
        }
        console.error('[notifications] failed to load notification data', loadError);
        setError('Notifications could not be loaded. Please try again.');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => { cancelled = true; };
  }, [userId, invalidateSession, updateNotifications]);

  const receiveNotification = useCallback((notification, show = true) => {
    if (seenNotificationIds.current.has(notification.id)) return;
    seenNotificationIds.current.add(notification.id);
    updateNotifications((current) => [notification, ...current].slice(0, 50));
    if (show) showToast(notification);
  }, [showToast, updateNotifications]);

  useEffect(() => {
    if (!userId || !ready) return undefined;
    return subscribeToNotifications(userId, (event) => {
      const notification = event.new;
      if (event.eventType === 'UPDATE') {
        updateNotifications((current) => current.map((item) => item.id === notification.id ? notification : item));
        return;
      }
      receiveNotification(notification);
    });
  }, [userId, ready, receiveNotification, updateNotifications]);

  useEffect(() => {
    const onMessage = (event) => {
      if (!userId) return;
      if (event.data?.type !== 'flixhub:push') return;
      const notification = {
        id: `push-${Date.now()}`,
        type: 'push',
        read_at: null,
        created_at: new Date().toISOString(),
        payload: {
          title: event.data.title,
          body: event.data.body,
          href: event.data.url,
          tag: event.data.tag,
        },
      };
      showToast(notification);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [showToast]);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const updateSettings = useCallback(async (patch) => {
    setError('');
    const next = { ...settingsRef.current, ...patch };
    try {
      const saved = await saveNotificationSettings(userId, next);
      settingsRef.current = saved;
      setSettings(saved);
      return saved;
    } catch (saveError) {
      console.error('[notifications] failed to save notification settings', saveError);
      setError('Could not save notification preferences. Please try again.');
      throw saveError;
    }
  }, [userId]);

  const enableBrowserNotifications = useCallback(async () => {
    setError('');
    let subscription;
    try {
      subscription = await enablePushNotifications(userId, session?.access_token);
      await updateSettings({
        notifications_enabled: true,
        in_app_enabled: true,
        notify_continue_watching: true,
        browser_enabled: true,
      });
      return subscription;
    } catch (pushError) {
      if (subscription) {
        try {
          await removePushSubscription(userId);
        } catch (cleanupError) {
          console.error('[notifications] failed to clean up push subscription', cleanupError);
        }
      }
      console.error('[notifications] could not enable background notifications', pushError);
      setError(pushError.message || 'Could not enable background notifications.');
      throw pushError;
    }
  }, [userId, session?.access_token, updateSettings]);

  const disableBrowserNotifications = useCallback(async () => {
    setError('');
    try {
      await removePushSubscription(userId);
      await updateSettings({
        notifications_enabled: false,
        in_app_enabled: false,
        notify_continue_watching: false,
        browser_enabled: false,
      });
    } catch (pushError) {
      console.error('[notifications] could not disable background notifications', pushError);
      setError(pushError.message || 'Could not disable background notifications.');
      throw pushError;
    }
  }, [userId, updateSettings]);

  const sendTestNotification = useCallback(async () => {
    if (!session?.access_token) throw new Error('Sign in to send a test notification.');
    await sendPushNotification(session.access_token, {
      title: 'FlixHub test',
      body: 'Background notifications are working on this device.',
      url: '/',
      tag: `flixhub-test-${Date.now()}`,
    });
  }, [session?.access_token]);

  const markRead = useCallback(async (notificationId) => {
    const previous = notificationsRef.current.find((item) => item.id === notificationId);
    if (!previous || previous.read_at) return true;
    const readAt = new Date().toISOString();
    setNotificationActionError('');
    updateNotifications((current) => current.map((item) => (
      item.id === notificationId ? { ...item, read_at: readAt } : item
    )));
    try {
      await markNotificationRead(userId, notificationId);
      return true;
    } catch (markError) {
      console.error('[notifications] failed to mark notification as read', markError);
      updateNotifications((current) => current.map((item) => (
        item.id === notificationId && item.read_at === readAt
          ? { ...item, read_at: previous.read_at }
          : item
      )));
      setNotificationActionError('Could not update notification read status. Please try again.');
      return false;
    }
  }, [userId, updateNotifications]);

  const markAllRead = useCallback(async () => {
    const previousReadAt = new Map(
      notificationsRef.current
        .filter((item) => !item.read_at)
        .map((item) => [item.id, item.read_at]),
    );
    if (!previousReadAt.size) return true;
    const readAt = new Date().toISOString();
    setNotificationActionError('');
    updateNotifications((current) => current.map((item) => (
      item.read_at ? item : { ...item, read_at: readAt }
    )));
    try {
      await markAllNotificationsRead(userId);
      return true;
    } catch (markError) {
      console.error('[notifications] failed to mark notifications as read', markError);
      updateNotifications((current) => current.map((item) => (
        previousReadAt.has(item.id) && item.read_at === readAt
          ? { ...item, read_at: previousReadAt.get(item.id) }
          : item
      )));
      setNotificationActionError('Could not update notification read status. Please try again.');
      return false;
    }
  }, [userId, updateNotifications]);

  const value = useMemo(() => ({
    notifications,
    unreadCount: notifications.filter((item) => !item.read_at).length,
    settings,
    ready,
    error,
    notificationActionError,
    updateSettings,
    enableBrowserNotifications,
    disableBrowserNotifications,
    sendTestNotification,
    markRead,
    markAllRead,
    dismissToast: () => setToast(null),
  }), [
    notifications, settings, ready, error, notificationActionError, updateSettings, enableBrowserNotifications,
    disableBrowserNotifications, sendTestNotification, markRead, markAllRead,
  ]);

  return (
    <NotificationsContext.Provider value={value}>
      {children}
      {toast && <Toast notification={toast} onDismiss={() => setToast(null)} />}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error('useNotifications must be used within NotificationsProvider.');
  return context;
}
