// ----------------------------------------------------------------------------
// Session-scoped scroll memory.
//
// Professional streaming apps restore your place in a list when you press
// "back". We approximate that by remembering each route's scroll offset in
// sessionStorage — it survives in-tab navigation but is cleared when the tab
// (or app session) ends, so it never lingers between visits.
// ----------------------------------------------------------------------------

const PREFIX = 'flixhub.scroll.';
const ROUTE_PREFIX = 'flixhub.scroll.route.';

const PLAYER_PREFIXES = ['/watch', '/live/'];

/** True for full-screen players that shouldn't restore/save scroll. */
export function isPlayerPath(pathname) {
  return PLAYER_PREFIXES.some((seg) => (
    seg === '/watch'
      ? pathname === seg || pathname.startsWith(`${seg}/`)
      : pathname.startsWith(seg)
  ));
}

/** Persist the current history entry's vertical scroll offset. */
export function saveScroll(entryKey, pathname) {
  try {
    const scrollY = String(window.scrollY);
    sessionStorage.setItem(PREFIX + entryKey, scrollY);
    if (pathname) sessionStorage.setItem(ROUTE_PREFIX + pathname, scrollY);
  } catch {
    /* storage unavailable — ignore */
  }
}

/** Read the saved history-entry scroll offset (0 when none / unavailable). */
export function readScroll(entryKey, fallbackPathname) {
  try {
    const raw = sessionStorage.getItem(PREFIX + entryKey);
    if (raw != null) return Number(raw);
    if (fallbackPathname) {
      const routeRaw = sessionStorage.getItem(ROUTE_PREFIX + fallbackPathname);
      if (routeRaw != null) return Number(routeRaw);
    }
    return 0;
  } catch {
    return 0;
  }
}

/** Remove any saved offset for a history entry. */
export function clearScroll(entryKey) {
  try {
    sessionStorage.removeItem(PREFIX + entryKey);
  } catch {
    /* ignore */
  }
}