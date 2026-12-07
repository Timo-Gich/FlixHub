import test from 'node:test';
import assert from 'node:assert/strict';
import { expectedReleaseDate, hasOfficialPlaybackAvailability } from './titleAvailability.mjs';

test('availability depends on official provider listings, not release dates', () => {
  assert.equal(hasOfficialPlaybackAvailability({ results: {} }), false);
  assert.equal(hasOfficialPlaybackAvailability({
    results: { US: { link: 'https://example.test' } },
  }), false);
  assert.equal(hasOfficialPlaybackAvailability({
    results: { GB: { flatrate: [{ provider_id: 8 }] } },
  }), true);
});

test('digital rental and purchase listings count as official availability', () => {
  assert.equal(hasOfficialPlaybackAvailability({
    results: { US: { rent: [{ provider_id: 9 }] } },
  }), true);
  assert.equal(hasOfficialPlaybackAvailability({
    results: { US: { buy: [{ provider_id: 9 }] } },
  }), true);
});

test('expected dates follow TMDb date corrections by media type', () => {
  assert.equal(expectedReleaseDate('movie', { release_date: '2027-01-02' }), '2027-01-02');
  assert.equal(expectedReleaseDate('tv', { first_air_date: '2027-03-04' }), '2027-03-04');
  assert.equal(expectedReleaseDate('tv', { first_air_date: 'TBA' }), null);
});
