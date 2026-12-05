import { expect, it } from 'vitest';
import * as copy from '../../packages/game/src/card-copy.ts';
import { CARD_BY_ID } from '../../packages/content/src/index.ts';
import { INDONESIAN_CITIES } from '../../packages/content/src/cities.ts';

it('updates fictional move instructions while preserving effect IDs and news attribution', () => {
  expect(typeof copy.withMatchCities).toBe('function');
  const card = CARD_BY_ID['berita-jembatan-darurat'];
  const original = structuredClone(card);
  const city = INDONESIAN_CITIES.find(city => city.regionCode === '32.75')!;
  const adjusted = copy.withMatchCities(card, { medan: city });
  expect(adjusted.text).toContain('Pindah ke Bekasi');
  expect(adjusted.text).not.toContain('Pindah ke Medan');
  expect(adjusted.effects).toEqual(original.effects);
  expect(adjusted.newsSourceIds).toEqual(original.newsSourceIds);
  expect(adjusted.sourceNote).toBe(original.sourceNote);
  expect(card).toEqual(original);
  expect(copy.withMatchCities(card)).toBe(card);
});

it('keeps the complete pool city-only and preserves DKI and Sorong province identities', () => {
  expect(INDONESIAN_CITIES).toHaveLength(98);
  expect(new Set(INDONESIAN_CITIES.map(city => city.regionCode)).size).toBe(98);
  expect(INDONESIAN_CITIES.filter(city => city.localityType === 'kota-administrasi')).toHaveLength(5);
  expect(INDONESIAN_CITIES.every(city => city.localityType === 'kota' || city.localityType === 'kota-administrasi')).toBe(true);
  expect(INDONESIAN_CITIES.some(city => /kabupaten|kepulauan seribu|timika|merauke|manokwari/i.test(city.name))).toBe(false);
  expect(INDONESIAN_CITIES.find(city => city.name === 'Sorong')).toMatchObject({ regionCode: '96.71', provinceName: 'Papua Barat Daya' });
  expect(INDONESIAN_CITIES.every(city => city.wage >= 2_000_000 && city.wage < 7_000_000 && city.year === 2026 && city.sourceUrl.startsWith('https://'))).toBe(true);
});
