import { Receiver } from '@upstash/qstash';
import { getAdminClient, configureVapid, sendPushToUser } from '../_lib/push.mjs';
import { expectedReleaseDate, hasOfficialPlaybackAvailability, titleName } from '../_lib/titleAvailability.mjs';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_TIMEOUT_MS = 12000;
const NOTIFICATION_TTL_DAYS = 30;
const CONTINUE_REMINDER_INTERVAL_DAYS = 7;
const RECENT_RELEASE_DAYS = 7;
const USER_BATCH_SIZE = 250;
const USER_CONCURRENCY = 4;
const REMINDER_CHECK_INTERVAL_MS = 10 * 60 * 1000;

function json(res, status, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(status).json(body);
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

export const config = { api: { bodyParser: false } };

async function fetchTMDB(path, apiKey) {
  const url = new URL(`${TMDB_BASE_URL}${path}`);
  url.searchParams.set('api_key', apiKey);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TMDB_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) {
      const error = new Error(`TMDb ${path} failed with HTTP ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTrackedDetails(path, id, apiKey) {
  try {
    return await fetchTMDB(`${path}/${encodeURIComponent(id)}`, apiKey);
  } catch (error) {
    if (error.status === 404) {
      console.warn(`[notifications cron] tracked TMDb title ${id} no longer exists`);
      return null;
    }
    throw error;
  }
}

async function checkReminderAvailability(reminder, apiKey) {
  if (!/^\d+$/.test(String(reminder.media_id))) {
    throw new Error('Reminder has an invalid TMDb identifier.');
  }
  const path = reminder.media_type === 'tv' ? '/tv' : '/movie';
  const details = await fetchTrackedDetails(path, reminder.media_id, apiKey);
  if (!details) return null;
  const providers = await fetchTMDB(
    `${path}/${encodeURIComponent(reminder.media_id)}/watch/providers`,
    apiKey,
  );
  return {
    details,
    title: titleName(details),
    expectedReleaseDate: expectedReleaseDate(reminder.media_type, details),
    available: hasOfficialPlaybackAvailability(providers),
  };
}

async function fetchActiveTitleReminders(admin, payloadMetrics) {
  const reminders = [];
  for (let offset = 0; ; offset += USER_BATCH_SIZE) {
    const { data, error } = await admin.from('title_reminders')
      .select('user_id, media_id, media_type, title, expected_release_date, last_checked_at')
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .range(offset, offset + USER_BATCH_SIZE - 1);
    if (error) throw error;
    recordFetchedPayload(payloadMetrics, data);
    reminders.push(...(data || []));
    if (!data || data.length < USER_BATCH_SIZE) break;
  }
  return reminders;
}

async function refreshReminderMetadata(admin, reminder, availability, checkedAt) {
  const { media_type: mediaType, media_id: mediaId, user_id: userId } = reminder;
  const { error } = await admin.from('title_reminders')
    .update({
      title: availability.title,
      expected_release_date: availability.expectedReleaseDate,
      last_checked_at: checkedAt,
      updated_at: checkedAt,
    })
    .eq('user_id', userId)
    .eq('media_type', mediaType)
    .eq('media_id', mediaId)
    .eq('status', 'active');
  if (error) throw error;
}

async function processTitleReminders(admin, settings, apiKey, reminders, payloadMetrics) {
  const browserEnabledUsers = new Set(
    settings.filter((entry) => entry.browser_enabled).map((entry) => entry.user_id),
  );
  const checksByTitle = new Map();
  const stats = { checked: 0, completed: 0, inserted: 0, pushed: 0, pushFailures: 0, failures: 0 };

  for (let offset = 0; offset < reminders.length; offset += USER_CONCURRENCY) {
    const batch = reminders.slice(offset, offset + USER_CONCURRENCY);
    await Promise.all(batch.map(async (reminder) => {
      const lastCheckedAt = Date.parse(reminder.last_checked_at || '');
      if (Number.isFinite(lastCheckedAt)
        && Date.now() - lastCheckedAt < REMINDER_CHECK_INTERVAL_MS) return;

      const key = `${reminder.media_type}:${reminder.media_id}`;
      let availabilityRequest = checksByTitle.get(key);
      if (!availabilityRequest) {
        availabilityRequest = checkReminderAvailability(reminder, apiKey);
        checksByTitle.set(key, availabilityRequest);
      }

      try {
        const availability = await availabilityRequest;
        const checkedAt = new Date().toISOString();
        stats.checked++;
        if (!availability) {
          const { error } = await admin.from('title_reminders')
            .update({ last_checked_at: checkedAt, updated_at: checkedAt })
            .eq('user_id', reminder.user_id)
            .eq('media_type', reminder.media_type)
            .eq('media_id', reminder.media_id)
            .eq('status', 'active');
          if (error) throw error;
          return;
        }

        if (!availability.available) {
          await refreshReminderMetadata(admin, reminder, availability, checkedAt);
          return;
        }

        await refreshReminderMetadata(admin, reminder, availability, checkedAt);
        const { data: inserted, error } = await admin.rpc('complete_title_reminder', {
          p_user_id: reminder.user_id,
          p_media_type: reminder.media_type,
          p_media_id: reminder.media_id,
          p_title: availability.title,
        });
        if (error) throw error;
        recordFetchedPayload(payloadMetrics, inserted);
        if (!inserted) return;
        stats.completed++;
        stats.inserted++;

        if (browserEnabledUsers.has(reminder.user_id)) {
          try {
            const result = await sendPushToUser(admin, reminder.user_id, {
              title: `${availability.title} is now available`,
              body: `${availability.title} is now available to watch on FlixHub.`,
              url: `/${reminder.media_type === 'tv' ? 'tv' : 'movie'}/${reminder.media_id}`,
              tag: `title-available:${reminder.media_type}:${reminder.media_id}`,
            }, (data) => recordFetchedPayload(payloadMetrics, data));
            stats.pushed += result.sent;
            stats.pushFailures += result.failed;
          } catch (error) {
            stats.pushFailures++;
            console.error(`[notifications cron] title-availability push failed for user ${reminder.user_id}`, error);
          }
        }
      } catch (error) {
        stats.failures++;
        console.error(
          `[notifications cron] availability check failed for ${reminder.media_type}:${reminder.media_id}`,
          error,
        );
      }
    }));
  }

  return stats;
}

function mediaType(entry) {
  return entry.type === 'tv' || entry.media_type === 'tv' ? 'tv' : 'movie';
}

function titleOf(media) {
  return media.title || media.name || 'Untitled';
}

function mediaHref(media) {
  return media.media_type === 'tv' ? `/tv/${media.id}` : `/movie/${media.id}`;
}

function dateWithinDays(value, days, now) {
  if (!value) return false;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return false;
  const age = now.getTime() - timestamp;
  return age >= 0 && age <= days * 24 * 60 * 60 * 1000;
}

function makeCandidate(type, dedupeKey, title, body, href, tag = dedupeKey) {
  return {
    type,
    dedupe_key: dedupeKey,
    payload: { title, body, href, tag },
  };
}

function recordFetchedPayload(metrics, data) {
  if (data == null) return;
  metrics.supabasePayloadBytes += Buffer.byteLength(JSON.stringify(data), 'utf8');
}

async function buildUserCandidates(admin, userId, trending, apiKey, now, payloadMetrics) {
  const [watchlistResult, historyResult] = await Promise.all([
    admin.from('watchlist_items')
      .select('media_id, media_type, saved_at')
      .eq('user_id', userId)
      .order('saved_at', { ascending: false })
      .limit(50),
    admin.from('history_items')
      .select('media_id, type, season, episode, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(100),
  ]);
  if (watchlistResult.error) throw watchlistResult.error;
  if (historyResult.error) throw historyResult.error;
  recordFetchedPayload(payloadMetrics, watchlistResult.data);
  recordFetchedPayload(payloadMetrics, historyResult.data);

  const watchlist = watchlistResult.data || [];
  const history = historyResult.data || [];
  if (!watchlist.length && !history.length) return [];

  const knownIds = new Set([
    ...watchlist.map((entry) => String(entry.media_id)),
    ...history.map((entry) => String(entry.media_id)),
  ]);
  const preferredMediaType = history.length
    ? mediaType(history[0])
    : (watchlist[0].media_type === 'tv' ? 'tv' : 'movie');

  const candidates = [];
  const week = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  week.setUTCDate(week.getUTCDate() - week.getUTCDay());
  const weekKey = week.toISOString().slice(0, 10);
  const trendingItem = (trending.results || [])
    .filter((item) => item?.id && item.media_type !== 'person' && !knownIds.has(String(item.id)))
    .filter((item) => item.media_type === preferredMediaType)
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0];

  if (trendingItem) {
    const type = trendingItem.media_type === 'tv' ? 'tv' : 'movie';
    const id = String(trendingItem.id);
    candidates.push(makeCandidate(
      'trending',
      `trending:${weekKey}:${type}:${id}`,
      `${titleOf(trendingItem)} is trending`,
      'A popular pick matching the kind of titles you watch.',
      mediaHref({ ...trendingItem, media_type: type }),
    ));
  }

  const recentEntry = history.find((entry) => entry.media_id);
  if (recentEntry) {
    const type = mediaType(recentEntry);
    const titleId = String(recentEntry.media_id);
    let recommendations = { results: [] };
    try {
      recommendations = await fetchTMDB(`/${type}/${encodeURIComponent(titleId)}/recommendations`, apiKey);
    } catch (error) {
      if (error.status !== 404) throw error;
      console.warn(`[notifications cron] recommendation source ${titleId} no longer exists`);
    }
    const recommendation = (recommendations.results || [])
      .filter((item) => item?.id && !knownIds.has(String(item.id)))
      .sort((a, b) => {
        return (b.vote_average || 0) - (a.vote_average || 0);
      })[0];
    if (recommendation) {
      const recommendedType = type;
      const id = String(recommendation.id);
      candidates.push(makeCandidate(
        'recommendation',
        `recommendation:${recommendedType}:${id}`,
        `Picked for you: ${titleOf(recommendation)}`,
        'Because you watched a recent title.',
        mediaHref({ ...recommendation, media_type: recommendedType }),
      ));
    }
  }

  const watchedEpisodeByShow = new Map();
  const trackedShows = new Set();
  for (const entry of history) {
    if (mediaType(entry) !== 'tv') continue;
    const id = String(entry.media_id);
    const episode = { season: Number(entry.season) || 0, episode: Number(entry.episode) || 0 };
    const previous = watchedEpisodeByShow.get(id);
    if (!previous || episode.season > previous.season
      || (episode.season === previous.season && episode.episode > previous.episode)) {
      watchedEpisodeByShow.set(id, episode);
    }
    trackedShows.add(id);
  }
  for (const entry of watchlist) {
    if (entry.media_type === 'tv') trackedShows.add(String(entry.media_id));
  }

  const releaseCandidates = [];
  const showIds = [...trackedShows].slice(0, 5);
  const showDetails = (await Promise.all(showIds.map((id) => fetchTrackedDetails('/tv', id, apiKey))))
    .filter(Boolean);
  for (const show of showDetails) {
    const episode = show.last_episode_to_air;
    if (!episode?.air_date || !dateWithinDays(episode.air_date, RECENT_RELEASE_DAYS, now)) continue;
    const watched = watchedEpisodeByShow.get(String(show.id));
    if (watched && (episode.season_number < watched.season
      || (episode.season_number === watched.season && episode.episode_number <= watched.episode))) continue;
    const season = Number(episode.season_number) || 0;
    const episodeNumber = Number(episode.episode_number) || 0;
    if (!season || !episodeNumber) continue;
    releaseCandidates.push({
      date: episode.air_date,
      candidate: makeCandidate(
        'new_release',
        `new-release:tv:${show.id}:s${season}e${episodeNumber}`,
        `New episode: ${titleOf(show)}`,
        `Season ${season}, episode ${episodeNumber} aired recently.`,
        `/watch/tv/${show.id}/${season}/${episodeNumber}`,
      ),
    });
  }

  const moviesToCheck = watchlist
    .filter((entry) => entry.media_type !== 'tv')
    .slice(0, 3);
  const movieDetails = (await Promise.all(moviesToCheck.map((entry) => (
    fetchTrackedDetails('/movie', entry.media_id, apiKey)
  )))).filter(Boolean);
  for (const movie of movieDetails) {
    if (!dateWithinDays(movie.release_date, RECENT_RELEASE_DAYS, now)) continue;
    releaseCandidates.push({
      date: movie.release_date,
      candidate: makeCandidate(
        'new_release',
        `new-release:movie:${movie.id}:${movie.release_date}`,
        `Now released: ${titleOf(movie)}`,
        'A movie on your watchlist was recently released.',
        mediaHref({ ...movie, media_type: 'movie' }),
      ),
    });
  }

  candidates.push(...releaseCandidates
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3)
    .map(({ candidate }) => candidate));
  return candidates;
}

async function buildContinueWatchingCandidate(admin, userId, now, payloadMetrics) {
  const { data: history, error: historyError } = await admin.from('history_items')
    .select('media_id, progress_seconds, duration_seconds, type, season, episode, watched_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(10);
  if (historyError) throw historyError;
  recordFetchedPayload(payloadMetrics, history);

  const latestByTitle = new Map();
  for (const entry of history || []) {
    const type = mediaType(entry);
    const id = String(entry.media_id);
    const titleKey = `${type}:${id}`;
    if (!latestByTitle.has(titleKey)) latestByTitle.set(titleKey, entry);
  }

  const unfinished = [...latestByTitle.values()].filter((entry) => {
    const progress = Number(entry.progress_seconds) || 0;
    const duration = Number(entry.duration_seconds) || 0;
    return progress > 0 && duration > 0 && progress < duration * 0.98;
  }).sort((a, b) => Date.parse(a.updated_at || a.watched_at) - Date.parse(b.updated_at || b.watched_at));
  if (!unfinished.length) return null;

  const { data: previousReminders, error: reminderError } = await admin.from('notifications')
    .select('created_at')
    .eq('user_id', userId)
    .eq('type', 'continue_watching')
    .order('created_at', { ascending: false })
    .limit(1);
  if (reminderError) throw reminderError;
  recordFetchedPayload(payloadMetrics, previousReminders);

  const lastReminderAt = Date.parse(previousReminders?.[0]?.created_at || '');
  if (Number.isFinite(lastReminderAt)
    && now.getTime() - lastReminderAt < CONTINUE_REMINDER_INTERVAL_DAYS * 24 * 60 * 60 * 1000) {
    return null;
  }

  let entry;
  for (const candidate of unfinished) {
    const type = mediaType(candidate);
    const id = String(candidate.media_id);
    const season = Number(candidate.season) || 0;
    const episode = Number(candidate.episode) || 0;
    const key = `continue-watching:${type}:${id}:${season}:${episode}`;
    const legacyKeyPrefix = `continue-watching:${id}:${season}:${episode}:`;
    const { count: exactMatches, error: exactError } = await admin.from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('type', 'continue_watching')
      .eq('dedupe_key', key);
    if (exactError) throw exactError;
    if (exactMatches) continue;

    const { count: legacyMatches, error: legacyError } = await admin.from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('type', 'continue_watching')
      .like('dedupe_key', `${legacyKeyPrefix}%`);
    if (legacyError) throw legacyError;
    if (!legacyMatches) {
      entry = candidate;
      break;
    }
  }
  if (!entry) return null;

  const type = mediaType(entry);
  const id = String(entry.media_id);
  const season = Number(entry.season) || 0;
  const episode = Number(entry.episode) || 0;
  const episodeLabel = type === 'tv' && season && episode ? ` · S${season} E${episode}` : '';
  const href = type === 'tv'
    ? season && episode ? `/watch/tv/${id}/${season}/${episode}` : `/tv/${id}`
    : `/watch/${id}`;
  const key = `continue-watching:${type}:${id}:${season}:${episode}`;
  return makeCandidate(
    'continue_watching',
    key,
    'Continue watching',
    `Pick up this title${episodeLabel} where you left off.`,
    href,
  );
}

async function getEnabledSettings(admin, payloadMetrics) {
  const settings = [];
  for (let offset = 0; ; offset += USER_BATCH_SIZE) {
    const { data, error } = await admin.from('notification_settings')
      .select('user_id, notifications_enabled, browser_enabled, notify_continue_watching')
      .eq('notifications_enabled', true)
      .range(offset, offset + USER_BATCH_SIZE - 1);
    if (error) throw error;
    recordFetchedPayload(payloadMetrics, data);
    settings.push(...(data || []));
    if (!data || data.length < USER_BATCH_SIZE) break;
  }
  return settings;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Method not allowed.' });
  }

  const { QSTASH_CURRENT_SIGNING_KEY: currentSigningKey, QSTASH_NEXT_SIGNING_KEY: nextSigningKey } = process.env;
  const configuredDestinationUrl = process.env.QSTASH_DESTINATION_URL;
  if (!currentSigningKey || !nextSigningKey || !configuredDestinationUrl) {
    return json(res, 503, { error: 'QStash signing keys and destination URL are not configured on the server.' });
  }
  let destinationUrl;
  try {
    const destination = new URL(configuredDestinationUrl);
    if (destination.protocol !== 'https:'
      || destination.pathname !== '/api/cron/notifications'
      || destination.username
      || destination.password
      || destination.search
      || destination.hash) {
      return json(res, 503, { error: 'QSTASH_DESTINATION_URL must be an HTTPS notification endpoint URL.' });
    }
    destinationUrl = destination.toString();
  } catch {
    return json(res, 503, { error: 'QSTASH_DESTINATION_URL must be an HTTPS notification endpoint URL.' });
  }
  const signature = req.headers['upstash-signature'];
  if (typeof signature !== 'string') return json(res, 401, { error: 'Unauthorized.' });

  const body = await readRawBody(req);
  let verified = false;
  try {
    verified = await new Receiver({ currentSigningKey, nextSigningKey })
      .verify({ signature, body, url: destinationUrl });
  } catch {
    return json(res, 401, { error: 'Unauthorized.' });
  }
  if (!verified) return json(res, 401, { error: 'Unauthorized.' });

  let admin;
  try {
    admin = getAdminClient();
  } catch (error) {
    console.error('[notifications cron] server credentials are not configured', error);
    return json(res, 503, { error: 'Notification database credentials are not configured.' });
  }

  const payloadMetrics = { supabasePayloadBytes: 0 };
  const cleanup = await admin.from('notifications')
    .delete()
    .neq('type', 'continue_watching')
    .lt('expires_at', new Date().toISOString());
  if (cleanup.error) return json(res, 500, { error: 'Could not clean up expired notifications.' });

  let settings;
  try {
    settings = await getEnabledSettings(admin, payloadMetrics);
  } catch (error) {
    console.error('[notifications cron] could not load user settings', error);
    return json(res, 500, { error: 'Could not load notification preferences.' });
  }
  let reminders;
  try {
    reminders = await fetchActiveTitleReminders(admin, payloadMetrics);
  } catch (error) {
    console.error('[notifications cron] could not load title reminders', error);
    return json(res, 500, { error: 'Could not load title reminders.' });
  }
  if (!settings.length && !reminders.length) {
    console.log('[notifications cron] run payload', {
      usersProcessed: 0,
      supabasePayloadBytes: payloadMetrics.supabasePayloadBytes,
    });
    return json(res, 200, { ok: true, users: 0, reminders: 0, inserted: 0, pushed: 0 });
  }

  if (settings.some((entry) => entry.browser_enabled)) {
    try {
      configureVapid();
    } catch (error) {
      console.error('[notifications cron] VAPID configuration is invalid', error);
      return json(res, 503, { error: 'Web Push is enabled for users, but VAPID configuration is missing or invalid.' });
    }
  }

  const apiKey = process.env.TMDB_API_KEY;
  let trending;
  let discoveryError;
  if (settings.length && !apiKey) {
    discoveryError = 'TMDB_API_KEY is not configured on the server.';
    console.error(`[notifications cron] ${discoveryError}`);
  } else if (settings.length) {
    try {
      trending = await fetchTMDB('/trending/all/day', apiKey);
    } catch (error) {
      discoveryError = 'Could not load current titles from TMDb.';
      console.error('[notifications cron] could not load trending titles', error);
    }
  }

  let totalInserted = 0;
  let totalPushed = 0;
  let pushFailures = 0;
  let candidateFailures = discoveryError ? 1 : 0;
  const expiresAt = new Date(Date.now() + NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  let reminderStats = { checked: 0, completed: 0, inserted: 0, pushed: 0, pushFailures: 0, failures: 0 };
  if (reminders.length) {
    if (!apiKey) {
      reminderStats.failures++;
      console.error('[notifications cron] TMDB_API_KEY is not configured; title reminders cannot be checked.');
    } else {
      try {
        reminderStats = await processTitleReminders(admin, settings, apiKey, reminders, payloadMetrics);
      } catch (error) {
        reminderStats.failures++;
        console.error('[notifications cron] title reminder processing failed', error);
      }
    }
    totalInserted += reminderStats.inserted;
    totalPushed += reminderStats.pushed;
    pushFailures += reminderStats.pushFailures;
    candidateFailures += reminderStats.failures;
  }

  for (let offset = 0; offset < settings.length; offset += USER_CONCURRENCY) {
    const batch = settings.slice(offset, offset + USER_CONCURRENCY);
    await Promise.all(batch.map(async (setting) => {
      const candidates = [];
      if (trending && apiKey) {
        try {
          candidates.push(...await buildUserCandidates(
            admin, setting.user_id, trending, apiKey, new Date(), payloadMetrics,
          ));
        } catch (error) {
          candidateFailures++;
          console.error(`[notifications cron] discovery candidate generation failed for user ${setting.user_id}`, error);
        }
      }
      if (setting.notify_continue_watching) {
        try {
          const continueCandidate = await buildContinueWatchingCandidate(
            admin, setting.user_id, new Date(), payloadMetrics,
          );
          if (continueCandidate) candidates.push(continueCandidate);
        } catch (error) {
          candidateFailures++;
          console.error(`[notifications cron] continue-watching candidate generation failed for user ${setting.user_id}`, error);
        }
      }

      for (const candidate of candidates) {
        const notificationExpiresAt = candidate.type === 'continue_watching'
          ? '9999-12-31T23:59:59.999Z'
          : expiresAt;
        const { data: inserted, error } = await admin.from('notifications')
          .upsert(
            { user_id: setting.user_id, ...candidate, expires_at: notificationExpiresAt },
            { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true },
          )
          .select('id')
          .maybeSingle();
        if (error) {
          console.error(`[notifications cron] could not save ${candidate.type} notification`, error);
          candidateFailures++;
          continue;
        }
        recordFetchedPayload(payloadMetrics, inserted);
        if (!inserted) continue;
        totalInserted++;

        if (setting.browser_enabled) {
          try {
            const result = await sendPushToUser(admin, setting.user_id, {
              title: candidate.payload.title,
              body: candidate.payload.body,
              url: candidate.payload.href,
              tag: candidate.payload.tag,
            }, (data) => recordFetchedPayload(payloadMetrics, data));
            totalPushed += result.sent;
            pushFailures += result.failed;
          } catch (error) {
            pushFailures++;
            console.error(`[notifications cron] push failed for user ${setting.user_id}`, error);
          }
        }
      }
    }));
  }

  const usersProcessed = new Set([
    ...settings.map((entry) => entry.user_id),
    ...reminders.map((entry) => entry.user_id),
  ]).size;
  console.log('[notifications cron] run payload', {
    usersProcessed,
    supabasePayloadBytes: payloadMetrics.supabasePayloadBytes,
  });

  return json(res, candidateFailures ? 207 : 200, {
    ok: candidateFailures === 0,
    users: settings.length,
    remindersChecked: reminderStats.checked,
    remindersCompleted: reminderStats.completed,
    inserted: totalInserted,
    pushed: totalPushed,
    pushFailures,
    candidateFailures,
    discoveryError,
  });
}
