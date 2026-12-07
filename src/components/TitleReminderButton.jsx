import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAuthError } from '../services/authService';
import ConfirmDialog from './ConfirmDialog';
import {
  cancelTitleReminder,
  fetchTitleReminder,
  saveTitleReminder,
  subscribeToTitleReminder,
} from '../services/reminderService';

export default function TitleReminderButton({
  mediaType,
  mediaId,
  title,
  snapshot,
  releaseDate,
  canSet = true,
}) {
  const { user, loading: authLoading, invalidateSession } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isSet, setIsSet] = useState(false);
  const [loading, setLoading] = useState(Boolean(user));
  const [busy, setBusy] = useState(false);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user?.id) {
      setIsSet(false);
      setLoading(false);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError('');
    fetchTitleReminder(user.id, mediaType, mediaId)
      .then((saved) => {
        if (active) setIsSet(saved);
      })
      .catch(async (loadError) => {
        if (!active) return;
        if (isAuthError(loadError)) {
          await invalidateSession(user.id);
          return;
        }
        console.error('[reminders] failed to load title reminder', loadError);
        setError('Reminder status could not be loaded. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = subscribeToTitleReminder(user.id, mediaType, mediaId, setIsSet);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.id, mediaType, mediaId, invalidateSession]);

  const toggleReminder = async () => {
    if (!user) {
      setSignInPrompt(true);
      return;
    }
    if (!isSet && !canSet) return;
    setBusy(true);
    setError('');
    try {
      if (isSet) {
        await cancelTitleReminder(user.id, mediaType, mediaId);
        setIsSet(false);
      } else {
        await saveTitleReminder(user.id, mediaType, mediaId, title, snapshot, releaseDate);
        setIsSet(true);
      }
    } catch (saveError) {
      if (isAuthError(saveError)) {
        await invalidateSession(user.id);
      } else {
        console.error('[reminders] failed to update title reminder', saveError);
        setError(isSet
          ? 'Could not cancel this reminder. Please try again.'
          : 'Could not set this reminder. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (!canSet && !isSet && !error) return null;

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={toggleReminder}
        disabled={authLoading || loading || busy || (!isSet && !canSet)}
        aria-pressed={isSet}
        aria-label={isSet ? `Cancel reminder for ${title}` : `Notify me when ${title} is available`}
        title={isSet ? 'Cancel reminder' : 'Set availability reminder'}
        className={`inline-flex items-center gap-2 rounded-md border px-6 py-3 text-base font-bold
                    transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70
                    disabled:cursor-wait disabled:opacity-60 ${
          isSet
            ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
            : 'border-white/30 bg-black/40 text-white hover:bg-white/10'
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {isSet
            ? <path d="m5 12 4 4L19 6" />
            : <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>}
        </svg>
        {loading || authLoading ? 'Loading…' : isSet ? 'Reminder Set' : 'Notify Me'}
      </button>
      <ConfirmDialog
        open={signInPrompt && !user}
        title="Sign in to set reminders"
        message="Sign in to save this reminder across devices."
        confirmLabel="Sign in"
        cancelLabel="Not now"
        danger={false}
        onClose={() => setSignInPrompt(false)}
        onConfirm={() => navigate('/login', {
          state: { from: `${location.pathname}${location.search}${location.hash}` },
        })}
      />
      {error && <p role="alert" className="max-w-64 text-center text-xs text-brand-light md:text-left">{error}</p>}
    </div>
  );
}
