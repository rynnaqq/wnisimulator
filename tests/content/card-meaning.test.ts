import { describe, expect, it } from 'vitest';
import { CARD_BY_ID, TILE_BY_ID } from '../../packages/content/src/index.ts';
import { applyGameAction, createGame as createFreshGame } from '../../packages/game/src/index.ts';
import type { GameState } from '../../packages/game/src/types.ts';

const seeds = [{ id: 'a', name: 'Ani', character: 0 }, { id: 'b', name: 'Budi', character: 1 }, { id: 'c', name: 'Citra', character: 2 }];
const value = (face: number) => () => (face - 0.5) / 6;
const act = (state: GameState, action: Parameters<typeof applyGameAction>[2], face = 1) => applyGameAction(state, state.decision.playerId, action, value(face));
// These editorial checks assert exact card deltas against their original Rp10m
// fixture. Fresh matches verify the Rp20m starting balance separately.
const createGame = (...args: Parameters<typeof createFreshGame>) => {
  const state = createFreshGame(...args);
  state.players.forEach((player) => { player.cash = 10_000_000; });
  return state;
};

function draw(cardId: string, prepare?: (state: GameState) => void): GameState {
  const card = CARD_BY_ID[cardId];
  let state = createGame(seeds, () => 0.4);
  state.players[0].position = card.deck === 'takdir' ? 9 : 4;
  state.decks[card.deck] = [cardId];
  prepare?.(state);
  let index = 0;
  state = applyGameAction(state, 'a', { type: 'roll' }, () => [0, 0.2][index++]);
  return act(state, { type: 'confirm_dice' });
}

describe('card instructions agree with resolved consequences', () => {
  it.each([
    ['berita-stempel-pindah', -250_000], ['berita-dana-kembali', 750_000],
    ['baru-loker-valid', 600_000], ['baru-berkas', -300_000],
  ] as const)('states the one-time bank transfer that actually resolves on %s', (cardId, amount) => {
    const card = CARD_BY_ID[cardId];
    expect(card.text).toContain(`Rp${Math.abs(amount).toLocaleString('id-ID')}`);
    expect(card.text).toContain('Negara');
    const state = draw(cardId);
    expect(state.players.map(player => player.cash)).toEqual([10_000_000 + amount, 10_000_000, 10_000_000]);
    expect(state.stateCash).toBe(-amount);
  });

  it.each([
    ['berita-qris-jepang', 400_000], ['berita-terumbu-dijaga', 500_000], ['berita-padel-komunitas', 350_000],
    ['berita-qris-haneda', 300_000], ['berita-patroli-terumbu', 450_000], ['berita-komunitas-padel', 500_000],
  ] as const)('pays the fictional opportunity on %s once from the game bank', (cardId, amount) => {
    const state = draw(cardId);
    expect(state.players.map(player => player.cash)).toEqual([10_000_000 + amount, 10_000_000, 10_000_000]);
    expect(state.stateCash).toBe(-amount);
    expect(state.turnIndex).toBe(1);
    expect(state.discards[CARD_BY_ID[cardId].deck].filter(id => id === cardId)).toHaveLength(1);
  });

  it('explains Patungan Pompa storage before its first payment can block on debt', () => {
    let state = draw('baru-pompa', state => { state.players[0].cash = 0; state.properties.aceh.ownerId = 'a'; });
    expect(state.decision.kind).toBe('liquidate');
    expect(state.players[0].hand).toContain('baru-pompa');
    expect(state.players[0].cash).toBe(0);
    expect(CARD_BY_ID['baru-pompa'].text).toMatch(/(?:sejak|begitu).*ditarik/i);
    state = act(state, { type: 'liquidate_property', tileId: 'aceh' });
    expect(state.players[0].cash).toBe(675_000);
    expect(state.players[0].hand).toContain('baru-pompa');
    expect(state.debt).toBeNull();
  });

  it.each([
    ['arisan', 300_000], ['baru-darurat', -150_000], ['pemilu', -150_000],
  ] as const)('limits %s transfers to opponents still playing and conserves the money', (cardId, amount) => {
    let state = draw(cardId, state => { state.players[2].status = 'bankrupt'; });
    if (cardId === 'pemilu') state = act(state, { type: 'effect_roll' }, 4);
    expect(CARD_BY_ID[cardId].text).toContain('masih bermain');
    expect(state.players.map(player => player.cash)).toEqual([10_000_000 + amount, 10_000_000 - amount, 10_000_000]);
    expect(state.stateCash).toBe(0);
  });

  it('makes the percentage expense depend on current cash, rounded down, without charging a certificate tax', () => {
    const state = draw('berita-tabungan-terkikis', state => { state.players[0].cash = 1_000_013; state.properties.aceh.ownerId = 'a'; });
    expect(state.players[0].cash).toBe(950_013);
    expect(state.stateCash).toBe(50_000);
    expect(CARD_BY_ID['berita-tabungan-terkikis'].text).toMatch(/5%.*uang tunai.*dibulatkan ke bawah/);
  });

  it.each([
    ['berita-horeg-kaca-getar', 1, 700_000],
    ['berita-horeg-kaca-getar', 3, 350_000],
    ['berita-horeg-kaca-getar', 5, 100_000],
    ['berita-video-panggilan', 1, 800_000],
    ['berita-video-panggilan', 4, 0],
    ['berita-suara-ibu-palsu', 1, 1_000_000],
    ['berita-suara-ibu-palsu', 3, 500_000],
    ['berita-suara-ibu-palsu', 5, 0],
  ] as const)('resolves every advertised viral-card die branch on %s face %i', (cardId, face, cost) => {
    const card = CARD_BY_ID[cardId];
    expect(card.text).toMatch(/dadu/i);
    const state = act(draw(cardId), { type: 'effect_roll' }, face);
    expect(state.players[0].cash).toBe(10_000_000 - cost);
    expect(state.decision.options.some(option => option.action.type === 'effect_roll')).toBe(false);
  });

  it.each([
    ['berita-coretax-putar', 'sekarang', 250_000, 0],
    ['berita-coretax-putar', 'tunggu', 0, 1],
    ['berita-bendera-komplek', 'sekarang', 150_000, 0],
    ['berita-bendera-komplek', 'tunggu', 0, 1],
    ['berita-kode-otorisasi', 'sekarang', 300_000, 0],
    ['berita-kode-otorisasi', 'tunggu', 0, 1],
    ['berita-subpangkalan-jauh', 'sekarang', 350_000, 0],
    ['berita-subpangkalan-jauh', 'tunggu', 0, 1],
  ] as const)('makes both choices on %s match the displayed cost or delay', (cardId, optionId, cost, skipped) => {
    const state = act(draw(cardId), { type: 'choose', optionId });
    expect(state.players[0].cash).toBe(10_000_000 - cost);
    expect(state.players[0].skipTurns).toBe(skipped);
  });

  it('describes the shield as a saved cancellation before a Musibah resolves', () => {
    const state = draw('baru-berkas', state => { state.players[0].hand = ['doa-orang-tua']; });
    expect(CARD_BY_ID['doa-orang-tua'].text).toMatch(/Musibah/);
    expect(state.decision.kind).toBe('card');
    const cancelled = act(state, { type: 'shield_card', cardId: 'doa-orang-tua' });
    expect(cancelled.players[0].cash).toBe(10_000_000);
    expect(cancelled.players[0].hand).toEqual([]);

    const takdir = draw('baterai-sekarat', state => { state.players[0].hand = ['doa-orang-tua']; });
    expect(takdir.decision.kind).toBe('choice');
    expect(takdir.decision.options.some(option => option.action.type === 'shield_card')).toBe(false);
  });

  it('does not promise Main Dukun can alter a card die', () => {
    expect(CARD_BY_ID['main-dukun'].text).toMatch(/dadu gerak/);
    const state = draw('rupiah-melemah', state => { state.players[0].hand = ['main-dukun']; });
    expect(state.decision.options.map(option => option.action.type)).toEqual(['effect_roll']);
    expect(act(state, { type: 'effect_roll' }, 6).players[0].hand).toEqual(['main-dukun']);
  });

  it.each(['pewaris', 'baru-tumpangan', 'baru-jalur-sepi'])('explains the saved third movement die on %s', cardId => {
    expect(CARD_BY_ID[cardId].text).toMatch(/dadu ketiga/);
    let state = createGame(seeds, () => 0.4);
    state.players[0].hand = [cardId];
    // Rebuild the public roll decision after this player becomes current again.
    state.players[2].skipTurns = 1;
    state.turnIndex = 2;
    state.decision = { kind: 'end', playerId: 'c', title: 'Lewati', description: '', options: [{ id: 'skip', label: 'Lewati', action: { type: 'skip_turn' } }] };
    state = act(state, { type: 'skip_turn' });
    state = act(state, { type: 'roll', cardId }, 2);
    expect(state.dice).toEqual([2, 2, 2]);
    expect(state.players[0].hand).toEqual([]);
  });

  it('describes Arus Balik as counterclockwise movement even when it is already active', () => {
    expect(CARD_BY_ID['arus-balik'].text).toMatch(/berlawanan.*jarum jam/);
    const state = draw('arus-balik', state => {
      state.direction = -1;
      state.reverseTurns = 5;
      state.players[0].position = 15;
    });
    expect(state.lastCard?.cardId).toBe('arus-balik');
    expect(state.direction).toBe(-1);
    expect(state.reverseTurns).toBe(2);
    expect(state.turnIndex).toBe(1);
  });

  it.each([[1, 2_500_000], [3, 1_000_000]])('explains the Pajak transfer on Rupiah Melemah die %i without charging ordinary tax', (face, amount) => {
    let state = draw('rupiah-melemah', state => {
      state.properties.aceh.ownerId = 'a';
      state.properties.medan.ownerId = 'a';
    });
    state = act(state, { type: 'effect_roll' }, face);
    expect(state.players[0].position).toBe(4);
    expect(state.players[0].cash).toBe(10_000_000 - amount);
    expect(state.lastCard?.outcome).toMatch(/Pajak/);
    expect(state.lastCard?.outcome).toContain(`Rp${amount.toLocaleString('id-ID')}`);
  });

  it.each([['macet-total', 5, 500_000], ['salah-masuk-tol', 3, 1_500_000]] as const)('describes %s as the next clockwise toll followed by one toll hop', (cardId, face, amount) => {
    const text = CARD_BY_ID[cardId].text;
    expect(text).toMatch(/searah jarum jam/);
    let state = draw(cardId, state => {
      state.direction = -1;
      state.reverseTurns = 9;
      state.players[0].position = 20;
    });
    state = act(state, { type: 'effect_roll' }, face);
    expect(state.players[0].position).toBe(5);
    expect(state.players[0].cash).toBe(10_000_000 - amount);
    expect(state.players[0].laps).toBe(0);
  });

  it('warns that PSN relocation resolves the drawing player destination', () => {
    let state = draw('psn', state => {
      state.players[1].position = 26;
      state.properties.jakarta = { ownerId: 'c', level: 1, toll: false };
    });
    state = act(state, { type: 'effect_roll' }, 2);
    state = act(state, { type: 'select_target', playerId: 'b' });
    expect(state.players[0].position).toBe(26);
    expect(state.players[1].position).toBe(12);
    expect(state.decision.kind).toBe('rent');
    expect(state.rent).toMatchObject({ playerId: 'a', tileId: 'jakarta', creditorId: 'c', amount: TILE_BY_ID.jakarta.rents![1] });
    expect(state.players[0].cash).toBe(10_000_000);
    expect(state.players[2].cash).toBe(10_000_000);
    state = act(state, { type: 'pay_rent', tileId: 'jakarta' });
    expect(state.players[0].cash).toBe(10_000_000 - TILE_BY_ID.jakarta.rents![1]);
    expect(state.players[2].cash).toBe(10_000_000 + TILE_BY_ID.jakarta.rents![1]);
    expect(CARD_BY_ID.psn.text).toMatch(/efek petak tujuan/);
  });

  it.each([
    ['berita-audit-gerai', 900_000, 500_000, 200_000],
    ['berita-pesangon-antre', 1_000_000, 600_000, 200_000],
    ['berita-cs-tiruan', 1_000_000, 600_000, 200_000],
    ['berita-backup-terakhir', 1_200_000, 700_000, 300_000],
    ['berita-kurs-pesanan', 900_000, 500_000, 200_000],
    ['berita-stok-air-usaha', 1_000_000, 600_000, 200_000],
    ['berita-kendaraan-muat-ulang', 800_000, 450_000, 200_000],
    ['berita-mutu-pekerjaan', 1_100_000, 700_000, 300_000],
    ['berita-investasi-logo', 1_200_000, 600_000, 200_000],
    ['berita-pompa-kewalahan', 950_000, 550_000, 250_000],
    ['berita-jam-kerja-turun', 800_000, 450_000, 200_000],
    ['berita-dapur-disinfeksi', 900_000, 500_000, 200_000],
    ['berita-ongkos-kirim-balik', 750_000, 450_000, 200_000],
  ] as const)('publishes the actual expense in every dice result for %s', (cardId, large, medium, small) => {
    for (const [face, expense] of [[1, large], [3, medium], [5, small]]) {
      const state = act(draw(cardId), { type: 'effect_roll' }, face);
      expect(state.players[0].cash, `${cardId}: ${face}`).toBe(10_000_000 - expense);
      const feedback = [...(state.events ?? [])].reverse().find(event => event.kind === 'dice_rolled' && event.context === 'card');
      expect(feedback?.kind === 'dice_rolled' ? feedback.outcome : '').toContain(`Bayar Rp${expense.toLocaleString('id-ID')} ke Negara`);
    }
  });

  it('makes Pulang dengan Kabar Baik an immediate gain and a destination without rent or salary', () => {
    const state = draw('berita-pulang-sampai', state => { state.properties.yogyakarta.ownerId = 'b'; });
    expect(state.players[0].position).toBe(29);
    expect(state.players[0].cash).toBe(10_550_000);
    expect(state.players[1].cash).toBe(10_000_000);
    expect(state.players[0].laps).toBe(0);
    expect(CARD_BY_ID['berita-pulang-sampai'].text).toMatch(/langsung/);
  });
});
