import { getSupabase } from './supabaseClient';

function requireSupabase() {
  const sb = getSupabase();
  if (!sb) throw new Error('Sign in with a configured Supabase account to set reminders.');
  return sb;
}

export async function fetchTitleReminder(userId, mediaType, mediaId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('title_reminders')
    .select('status')
    .eq('user_id', userId)
    .eq('media_type', mediaType)
    .eq('media_id', String(mediaId))
    .maybeSingle();
  if (error) throw error;
  return data?.status === 'active' || data?.status === 'completed';
}

export async function saveTitleReminder(userId, mediaType, mediaId, title, snapshot, releaseDate) {
  const sb = requireSupabase();
  const { error } = await sb
    .from('title_reminders')
    .upsert(
      {
        user_id: userId,
        media_type: mediaType,
        media_id: String(mediaId),
        title,
        snapshot,
        expected_release_date: releaseDate || null,
        status: 'active',
        completed_at: null,
        cancelled_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,media_type,media_id' },
    );
  if (error) throw error;
}

export async function cancelTitleReminder(userId, mediaType, mediaId) {
  const sb = requireSupabase();
  const { error } = await sb
    .from('title_reminders')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', userId)
    .eq('media_type', mediaType)
    .eq('media_id', String(mediaId));
  if (error) throw error;
}

export function subscribeToTitleReminder(userId, mediaType, mediaId, onChange) {
  const sb = getSupabase();
  if (!sb || !userId) return () => {};
  const channel = sb
    .channel(`title-reminder:${userId}:${mediaType}:${mediaId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'title_reminders',
        filter: `user_id=eq.${userId}`,
      },
      (event) => {
        if (event.new?.media_type === mediaType && String(event.new?.media_id) === String(mediaId)) {
          onChange(event.new.status === 'active' || event.new.status === 'completed');
        } else if (
          event.eventType === 'DELETE'
          && event.old?.media_type === mediaType
          && String(event.old?.media_id) === String(mediaId)
        ) {
          onChange(false);
        }
      },
    )
    .subscribe((status, error) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error('[reminders] realtime subscription failed', status, error);
      }
    });
  return () => {
    sb.removeChannel(channel);
  };
}
