// ----------------------------------------------------------------------------
// Cloud library adapter (Supabase). Mirrors the localStorage entry shapes so
// UI code doesn't care where data lives. All functions no-op/empty when
// Supabase isn't configured or the user is a guest.
// ----------------------------------------------------------------------------

import { getSupabase } from './supabaseClient';
import { MAX_HISTORY } from './libraryService';

export const MEDIA_SNAPSHOT_COLUMNS = `
  snapshot_id:snapshot->id,
  snapshot_title:snapshot->>title,
  snapshot_name:snapshot->>name,
  snapshot_media_type:snapshot->>media_type,
  snapshot_poster_path:snapshot->>poster_path,
  snapshot_backdrop_path:snapshot->>backdrop_path,
  snapshot_release_date:snapshot->>release_date,
  snapshot_first_air_date:snapshot->>first_air_date,
  snapshot_vote_average:snapshot->vote_average,
  snapshot_original_language:snapshot->>original_language,
  snapshot_overview:snapshot->>overview,
  snapshot_genre_ids:snapshot->genre_ids
`;

export const LIVE_SNAPSHOT_COLUMNS = `
  channel_snapshot_id:snapshot->id,
  channel_name:snapshot->>name,
  channel_logo:snapshot->>logo,
  channel_category:snapshot->>category,
  channel_country:snapshot->>country,
  channel_stream_url:snapshot->>streamUrl,
  channel_tvg_id:snapshot->>tvgId,
  channel_source:snapshot->>source,
  channel_user_agent:snapshot->>userAgent
`;

function fromMediaSnapshot(row) {
  const numericMediaId = Number(row.media_id);
  return {
    id: row.snapshot_id ?? (Number.isFinite(numericMediaId) ? numericMediaId : row.media_id),
    title: row.snapshot_title,
    name: row.snapshot_name,
    media_type: row.snapshot_media_type || row.media_type || row.type,
    poster_path: row.snapshot_poster_path,
    backdrop_path: row.snapshot_backdrop_path,
    release_date: row.snapshot_release_date,
    first_air_date: row.snapshot_first_air_date,
    vote_average: row.snapshot_vote_average,
    original_language: row.snapshot_original_language,
    overview: row.snapshot_overview,
    genre_ids: row.snapshot_genre_ids || [],
  };
}

function toWatchLaterRow(userId, entry) {
  return {
    user_id: userId,
    media_id: String(entry.movie.id),
    media_type: entry.movie.media_type || 'movie',
    snapshot: entry.movie,
    saved_at: new Date(entry.savedAt || Date.now()).toISOString(),
    collection_id: entry.collectionId || null,
  };
}

export function fromWatchLaterRow(row) {
  return {
    movie: fromMediaSnapshot(row),
    savedAt: new Date(row.saved_at).getTime(),
    collectionId: row.collection_id || null,
  };
}

export function fromCollectionRow(row) {
  return {
    id: row.id,
    name: row.name,
    createdAt: new Date(row.created_at).getTime(),
  };
}

function toHistoryRow(userId, entry) {
  return {
    user_id: userId,
    media_id: String(entry.movie.id),
    snapshot: entry.movie,
    progress_seconds: entry.progressSeconds || 0,
    duration_seconds: entry.durationSeconds || 0,
    type: entry.type || null,
    season: entry.season || 0,
    episode: entry.episode || 0,
    watched_at: new Date(entry.watchedAt || Date.now()).toISOString(),
    updated_at: new Date(entry.updatedAt || entry.watchedAt || Date.now()).toISOString(),
  };
}

export function fromHistoryRow(row) {
  return {
    movie: fromMediaSnapshot(row),
    watchedAt: new Date(row.watched_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
    progressSeconds: row.progress_seconds || 0,
    durationSeconds: row.duration_seconds || 0,
    type: row.type,
    season: row.season,
    episode: row.episode,
  };
}

function toFavLiveRow(userId, entry) {
  return {
    user_id: userId,
    channel_id: String(entry.channel?.id ?? entry.channel?.name ?? ''),
    snapshot: entry.channel,
    saved_at: new Date(entry.savedAt || Date.now()).toISOString(),
  };
}

export function fromFavLiveRow(row) {
  return {
    channel: {
      id: row.channel_snapshot_id ?? row.channel_id,
      name: row.channel_name,
      logo: row.channel_logo,
      category: row.channel_category,
      country: row.channel_country,
      streamUrl: row.channel_stream_url,
      tvgId: row.channel_tvg_id,
      source: row.channel_source,
      userAgent: row.channel_user_agent || '',
    },
    savedAt: new Date(row.saved_at).getTime(),
  };
}

export async function createCloudCollection(userId, name) {
  const sb = getSupabase();
  if (!sb || !userId) return null;
  const { data, error } = await sb.from('collections')
    .insert({ user_id: userId, name })
    .select('id, name, created_at')
    .single();
  if (error) throw error;
  return fromCollectionRow(data);
}

export async function renameCloudCollection(userId, id, name) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('collections').update({ name }).eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function deleteCloudCollection(userId, id) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('collections').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function moveCloudWatchLater(userId, mediaId, collectionId) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('watchlist_items')
    .update({ collection_id: collectionId })
    .eq('user_id', userId)
    .eq('media_id', String(mediaId));
  if (error) throw error;
}

export async function upsertCloudWatchLater(userId, items) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  if (!items.length) return;
  const { error } = await sb.from('watchlist_items').upsert(items.map((e) => toWatchLaterRow(userId, e)), { onConflict: 'user_id,media_id' });
  if (error) throw error;
}

export async function deleteCloudWatchLater(userId, mediaId) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('watchlist_items').delete().eq('user_id', userId).eq('media_id', String(mediaId));
  if (error) throw error;
}

export async function upsertCloudHistory(userId, items) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  if (!items.length) return;
  const rows = items.slice(0, MAX_HISTORY).map((e) => toHistoryRow(userId, e));
  const { error } = await sb.from('history_items').upsert(rows, { onConflict: 'user_id,media_id,season,episode' });
  if (error) throw error;
}

export async function deleteCloudHistory(userId, mediaId) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('history_items').delete().eq('user_id', userId).eq('media_id', String(mediaId));
  if (error) throw error;
}

export async function clearCloudHistory(userId) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('history_items').delete().eq('user_id', userId);
  if (error) throw error;
}

export async function upsertCloudFavLive(userId, items) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  if (!items.length) return;
  const { error } = await sb.from('favorites_live').upsert(items.map((e) => toFavLiveRow(userId, e)), { onConflict: 'user_id,channel_id' });
  if (error) throw error;
}

export async function deleteCloudFavLive(userId, channelId) {
  const sb = getSupabase();
  if (!sb || !userId) return;
  const { error } = await sb.from('favorites_live').delete().eq('user_id', userId).eq('channel_id', String(channelId));
  if (error) throw error;
}
