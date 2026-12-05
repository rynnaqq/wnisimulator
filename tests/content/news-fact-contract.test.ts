import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CARDS, CARD_BY_ID, NEWS_SOURCES } from '../../packages/content/src/index.ts';
import { withMatchCities } from '../../packages/game/src/card-copy.ts';

describe('checked news context and separate game rules', () => {
  it('keeps every audited card and its mechanical definition', () => {
    const rules = CARDS.map(({ id, sentiment, stop, effects }) => ({ id, sentiment, stop, effects })).sort((a, b) => a.id.localeCompare(b.id));
    const canonical = JSON.stringify(rules, (key, value) => ['text', 'label', 'description'].includes(key) ? undefined : value);
    expect(createHash('sha256').update(canonical).digest('hex')).toBe('90087004da89e162ed8972605534dcc96cdeb22d49bae89fe93d7e7a028e7ad8');
  });

  it('separates sourced facts from simulated consequences on all 217 news cards', () => {
    const cards = CARDS.filter(card => card.newsSourceIds?.length);
    expect(cards).toHaveLength(217);
    for (const card of cards) {
      const parts = card.text.split('Efek permainan:');
      expect(parts, card.id).toHaveLength(2);
      expect(parts[0].trim().length, card.id).toBeGreaterThan(15);
      expect(parts[0], card.id).not.toMatch(/\bkamu\b|\bmu\b|fiktif|rekaan|cerita ini/i);
      expect(parts[1].trim().length, card.id).toBeGreaterThan(12);
      expect(card.sourceNote).toMatch(/Efek permainan/);
      for (const id of card.newsSourceIds ?? []) expect(NEWS_SOURCES[id], `${card.id}: ${id}`).toBeDefined();
    }
  });

  it('replaces thematic citations with the actual relevant report', () => {
    expect(CARD_BY_ID['berita-stempel-pindah'].newsSourceIds).toEqual(['ombudsman-laporan-2024']);
    expect(CARD_BY_ID['berita-tap-transport'].newsSourceIds).toEqual(['bi-qris-tap-2025']);
    expect(CARD_BY_ID['berita-jembatan-darurat'].newsSourceIds).toEqual(['bnpb-banjir-sumbar-2025']);
    expect(CARD_BY_ID['berita-padel-komunitas'].text.split('Efek permainan:')[0]).not.toMatch(/pesanan|bayaran|pendapatan|pelanggan/i);
  });

  it('does not rewrite a factual place name when matching board cities', () => {
    const card = { ...CARD_BY_ID['berita-longsor-jalur'], text: 'BNPB melaporkan pemulihan akses di Padang. Efek permainan: Pindah ke Padang tanpa efek petak atau gaji.' };
    const cities = { padang: { regionCode: '11.75', name: 'Subulussalam', provinceCode: '11', provinceName: 'Aceh', group: 'Sumatera', color: '#fff', year: 2026, wage: 3685615, wageType: 'UMP' as const, sourceUrl: 'https://example.com', sourceTitle: 'Acuan' } };
    const adapted = withMatchCities(card, cities);
    expect(adapted.text).toBe('BNPB melaporkan pemulihan akses di Padang. Efek permainan: Pindah ke Subulussalam tanpa efek petak atau gaji.');
  });
});
