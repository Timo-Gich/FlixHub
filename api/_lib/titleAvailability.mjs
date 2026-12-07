const PLAYABLE_PROVIDER_TYPES = ['flatrate', 'free', 'ads', 'rent', 'buy'];

export function expectedReleaseDate(mediaType, details) {
  const date = mediaType === 'tv' ? details?.first_air_date : details?.release_date;
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : null;
}

export function hasOfficialPlaybackAvailability(response) {
  const regions = response?.results;
  if (!regions || typeof regions !== 'object') return false;
  return Object.values(regions).some((region) => (
    PLAYABLE_PROVIDER_TYPES.some((type) => Array.isArray(region?.[type]) && region[type].length > 0)
  ));
}

export function titleName(details) {
  return details?.title || details?.name || 'Untitled';
}
