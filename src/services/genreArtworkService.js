import { discoverTitles, getBackdropUrl } from './tmdbService';

export const GENRE_ARTWORK_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const ASSIGNMENT_STORAGE_KEY = 'flixhub.genreArtworkAssignments';
const MAX_CACHED_ARTWORK_REQUESTS = 60;
const artworkRequests = new Map();
const artworkStates = new Map();

export function getGenreArtworkWeek(now = Date.now()) {
  return Math.floor(now / GENRE_ARTWORK_WEEK_MS);
}

function removeStoredAssignments() {
  try {
    sessionStorage.removeItem(ASSIGNMENT_STORAGE_KEY);
  } catch (error) {
    console.error('Unable to clear invalid genre artwork assignments.', error);
  }
}

function readStoredAssignments() {
  try {
    const raw = sessionStorage.getItem(ASSIGNMENT_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    const isPathMap = (map) =>
      typeof map === 'object'
      && map !== null
      && Object.values(map).every((path) => typeof path === 'string' && path.startsWith('/'));
    if (
      !value
      || !Number.isInteger(value.week)
      || !isPathMap(value.assignments)
      || !isPathMap(value.previousAssignments)
    ) {
      removeStoredAssignments();
      return null;
    }
    return value;
  } catch (error) {
    if (error instanceof SyntaxError) {
      removeStoredAssignments();
      return null;
    }
    console.error('Unable to restore weekly genre artwork.', error);
    return null;
  }
}

function getArtworkState(week) {
  if (artworkStates.has(week)) return artworkStates.get(week);
  const stored = readStoredAssignments();
  const isSameWeek = stored?.week === week;
  const previousAssignments = isSameWeek
    ? stored.previousAssignments
    : stored?.week === week - 1
      ? stored.assignments
      : {};
  const assignments = isSameWeek ? stored.assignments : {};
  const state = {
    assignments,
    previousAssignments,
    usedPaths: new Set(Object.values(assignments)),
  };
  artworkStates.set(week, state);
  while (artworkStates.size > 2) {
    artworkStates.delete(artworkStates.keys().next().value);
  }
  return state;
}

function persistArtworkState(week, state) {
  try {
    sessionStorage.setItem(ASSIGNMENT_STORAGE_KEY, JSON.stringify({
      week,
      assignments: state.assignments,
      previousAssignments: state.previousAssignments,
    }));
  } catch (error) {
    console.error('Unable to preserve weekly genre artwork.', error);
  }
}

async function selectArtwork(mediaType, genreId, week) {
  const genreKey = `${mediaType}:${genreId}`;
  const state = getArtworkState(week);
  const existingPath = state.assignments[genreKey];
  if (existingPath) return getBackdropUrl(existingPath, 780);

  const filters = {
    with_genres: String(genreId),
    sort_by: 'popularity.desc',
  };
  const firstPage = await discoverTitles(mediaType, filters, { page: 1 });
  let candidates = [...new Set(
    (firstPage.results ?? []).map((item) => item.backdrop_path).filter(Boolean),
  )];

  const previousPath = state.previousAssignments[genreKey];
  const chooseAvailablePath = (paths) => {
    if (paths.length === 0) return null;
    const start = week % paths.length;
    for (let offset = 0; offset < paths.length; offset += 1) {
      const candidate = paths[(start + offset) % paths.length];
      if (candidate !== previousPath && !state.usedPaths.has(candidate)) {
        return candidate;
      }
    }
    return null;
  };
  let selectedPath = chooseAvailablePath(candidates);
  if (!selectedPath && firstPage.total_pages > 1) {
    const secondPage = await discoverTitles(mediaType, filters, { page: 2 });
    candidates = [...new Set([
      ...candidates,
      ...(secondPage.results ?? []).map((item) => item.backdrop_path).filter(Boolean),
    ])];
    selectedPath = chooseAvailablePath(candidates);
  }
  if (!selectedPath) return null;

  state.assignments[genreKey] = selectedPath;
  state.usedPaths.add(selectedPath);
  persistArtworkState(week, state);
  return getBackdropUrl(selectedPath, 780);
}

export function fetchGenreArtwork(mediaType, genreId, week) {
  const key = `${week}:${mediaType}:${genreId}`;
  if (!artworkRequests.has(key)) {
    const request = selectArtwork(mediaType, genreId, week);
    artworkRequests.set(key, request);
    while (artworkRequests.size > MAX_CACHED_ARTWORK_REQUESTS) {
      artworkRequests.delete(artworkRequests.keys().next().value);
    }
    request.catch(() => {
      if (artworkRequests.get(key) === request) artworkRequests.delete(key);
    });
  }
  return artworkRequests.get(key);
}
