import { isPlayerPath } from './scrollMem';

const STORAGE_KEY = 'flixhub.navigation.entries';
const MAX_ENTRIES = 60;

let entries = [];
let currentIndex = -1;

function persistEntries() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ entries, currentIndex }));
  } catch {
    // Navigation still works for the current page when storage is unavailable.
  }
}

function restoreEntries(location) {
  if (location.key === 'default') return false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (!Array.isArray(saved?.entries) || !Number.isInteger(saved.currentIndex)) return false;
    const index = saved.entries.findIndex((entry) => (
      entry?.key === location.key
      && entry.pathname === location.pathname
      && entry.search === location.search
    ));
    if (index < 0) return false;
    entries = saved.entries.filter((entry) => typeof entry?.key === 'string').slice(-MAX_ENTRIES);
    currentIndex = entries.findIndex((entry) => entry.key === location.key);
    return currentIndex >= 0;
  } catch {
    return false;
  }
}

export function trackAppLocation(location, navigationType) {
  const entry = {
    key: location.key,
    pathname: location.pathname,
    search: location.search,
  };

  if (currentIndex < 0) {
    if (!restoreEntries(location)) {
      entries = [entry];
      currentIndex = 0;
    }
    persistEntries();
    return;
  }

  if (navigationType === 'PUSH') {
    entries = entries.slice(0, currentIndex + 1);
    entries.push(entry);
    if (entries.length > MAX_ENTRIES) entries.shift();
    currentIndex = entries.length - 1;
  } else if (navigationType === 'REPLACE') {
    entries[currentIndex] = entry;
  } else {
    const index = entries.findIndex((item) => item.key === location.key);
    if (index < 0) {
      entries = [entry];
      currentIndex = 0;
    } else {
      currentIndex = index;
    }
  }

  persistEntries();
}

export function getAppBackDelta(location) {
  if (currentIndex <= 0 || entries[currentIndex]?.key !== location.key) return null;

  for (let index = currentIndex - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (isPlayerPath(entry.pathname) || entry.pathname === location.pathname) continue;
    return index - currentIndex;
  }

  return null;
}

export function hasPriorAppPath(locationKey, pathname) {
  if (currentIndex < 0 || entries[currentIndex]?.key !== locationKey) return false;
  return entries
    .slice(0, currentIndex)
    .some((entry) => entry.pathname === pathname);
}
