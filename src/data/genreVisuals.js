const GENRE_IMAGES = [
  'photo-1500530855697-b586d89ba3ee',
  'photo-1470252649378-9c29740c9fa8',
  'photo-1535016120720-40c646be5580',
  'photo-1514525253161-7a46d19cd819',
  'photo-1519608487953-e999c86e7455',
  'photo-1470770841072-f978cf4d019e',
  'photo-1485846234645-a62644f84728',
  'photo-1500534623283-312aade485b7',
  'photo-1534447677768-be436bb09401',
  'photo-1518005020951-eccb494ad742',
  'photo-1511497584788-876760111969',
  'photo-1492684223066-81342ee5ff30',
  'photo-1485470733090-0aae1788d5af',
  'photo-1518837695005-2083093ee35b',
  'photo-1446776811953-b23d57bd21aa',
  'photo-1478720568477-152d9b164e26',
  'photo-1489599849927-2ee91cede3ba',
  'photo-1506157786151-b8491531f063',
  'photo-1490750967868-88aa4486c946',
  'photo-1497250681960-ef046c08a56e',
  'photo-1507525428034-b723cf961d3e',
  'photo-1464822759023-fed622ff2c3b',
  'photo-1470225620780-dba8ba36b745',
  'photo-1472214103451-9374bd1c798e',
  'photo-1493246507139-91e8fad9978e',
  'photo-1469474968028-56623f02e42e',
  'photo-1497366754035-f200968a6e72',
];

const IMAGE_BY_GENRE = {
  Action: 0,
  Adventure: 1,
  Animation: 2,
  Comedy: 3,
  Crime: 4,
  Documentary: 5,
  Drama: 6,
  Family: 7,
  Fantasy: 8,
  History: 9,
  Horror: 10,
  Music: 11,
  Mystery: 12,
  Romance: 13,
  'Science Fiction': 14,
  'TV Movie': 15,
  Thriller: 16,
  War: 17,
  Western: 18,
};

const TV_ONLY_GENRE_IMAGES = {
  'Action & Adventure': 19,
  Kids: 20,
  News: 21,
  Reality: 22,
  'Sci-Fi & Fantasy': 23,
  Soap: 24,
  Talk: 25,
  'War & Politics': 26,
};

export function getGenreArtwork(genre, index = 0, mediaType = 'movie') {
  const imageIndex = (
    mediaType === 'tv' ? TV_ONLY_GENRE_IMAGES[genre.name] : undefined
  ) ?? IMAGE_BY_GENRE[genre.name] ?? (index % GENRE_IMAGES.length);
  return `https://images.unsplash.com/${GENRE_IMAGES[imageIndex]}?auto=format&fit=crop&w=1000&q=85`;
}

export function slugifyGenre(name) {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
