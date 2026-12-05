export * from './types.ts';
export * from './admin-abuse.ts';
export { TILES, CARDS, CARD_BY_ID, TILE_BY_ID } from '../../content/src/index.ts';
export { getMatchTiles, getMatchTile } from './market.ts';
export { movementDirection } from './admin-effects.ts';

import { CARDS, CARD_BY_ID, TILES } from '../../content/src/index.ts';
import { editorialCopy, withCardCopy, withMatchCities } from './card-copy.ts';
import { createPropertyMarket, getMatchTile, getMatchTiles } from './market.ts';
import { jailQuizExpired, jailQuizView, JAIL_QUIZ_ATTEMPTS, JAIL_QUIZ_BAIL, resolveJailQuiz, startJailQuiz } from './jail-quiz.ts';
import { parseAdminAbuseAction } from './admin-abuse.ts';
import type { AdminAbuseAction } from './admin-abuse.ts';
import { cardsProtected, expireLapProtection, movementDirection, rollDice, taxProtected } from './admin-effects.ts';
import type { CardCopies, CreateGameOptions } from './types.ts';
import type { Card, DeckKind, DecisionOption, Effect, GameAction, GameDecision, GameFeedbackEvent, GameState, GameView, Player, PlayerSeed, PropertyState, QueuedEffect, Tile } from './types.ts';

const START_CASH = 20_000_000;
const SALARY = 1_000_000;
const STATE = 'state';
const JAIL_INDEX = TILES.findIndex((tile) => tile.kind === 'jail');

const clone = <T>(value: T): T => structuredClone(value);
const activePlayers = (state: GameState): Player[] => state.players.filter((player) => player.status === 'active');
const current = (state: GameState): Player => state.players[state.turnIndex];
const gameCard = (state: GameState, id: string): Card => {
  const card = CARD_BY_ID[id];
  return card ? withMatchCities(withCardCopy(card, state.cardCopies?.[id]), state.propertyCities) : card;
};
const formatRp = (amount: number): string => `Rp${amount.toLocaleString('id-ID')}`;

function shuffle<T>(items: T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.max(0, Math.min(0.999999999, rng())) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function log(state: GameState, text: string, kind: GameState['log'][number]['kind'] = 'info'): void {
  state.log.push({ id: state.log.length ? state.log[state.log.length - 1].id + 1 : 1, turn: state.turn, text, kind, ...(/admin abuse/i.test(text) ? { adminOnly: true } : {}) });
  if (state.log.length > 200) state.log.splice(0, state.log.length - 200);
}

type NewFeedbackEvent<Event = GameFeedbackEvent> = Event extends GameFeedbackEvent ? Omit<Event, 'id' | 'turn'> : never;

function lastCardWasBlocked(lastCard: GameState['lastCard'], events: readonly GameFeedbackEvent[]): boolean {
  if (!lastCard) return false;
  if (lastCard.blockedByAdmin === true) return true;
  const latest = [...events].reverse().find((event) => event.kind === 'card_drawn' && event.playerId === lastCard.playerId && event.cardId === lastCard.cardId);
  return latest?.kind === 'card_drawn' && latest.blockedByAdmin === true;
}

function recordFeedback(state: GameState, event: NewFeedbackEvent): void {
  const events = state.events ??= [];
  events.push({ ...event, id: (events.at(-1)?.id ?? 0) + 1, turn: state.turn });
  if (events.length > 40) events.splice(0, events.length - 40);
}

function decision(playerId: string, kind: GameDecision['kind'], title: string, description: string, options: DecisionOption[]): GameDecision {
  return { playerId, kind, title, description, options };
}

function heldCard(player: Player, kind: 'shield' | 'dukun' | 'heir'): string | undefined {
  return player.hand.find((id) => CARD_BY_ID[id]?.effects.some((effect) => effect.type === 'hold' && effect.card === kind));
}

/** Consume only a scheduled skipped turn; returning from Bekasi never resolves its tile. */
function consumeSkippedTurn(state: GameState): boolean {
  const player = current(state);
  if (player.bekasiReturn === null && player.skipTurns <= 0) return false;
  player.skipTurns = Math.max(0, player.skipTurns - 1);
  if (player.bekasiReturn !== null) {
    player.position = player.bekasiReturn;
    player.bekasiReturn = null;
  }
  return true;
}

function rollDecision(state: GameState): void {
  const player = current(state);
  if (player.jailed) {
    jailReadyDecision(state);
    return;
  }
  movementRollDecision(state);
}

function jailReadyDecision(state: GameState): void {
  const player = current(state);
  state.decision = decision(player.id, 'jail', 'Uji sejarah untuk bebas', `Jawab benar untuk bebas dari Lapas. Maksimal 3 kesempatan, 10 detik per soal. Sisa ${Math.max(0, JAIL_QUIZ_ATTEMPTS - player.jailAttempts)} kesempatan. Gagal tiga kali: tebusan ${formatRp(JAIL_QUIZ_BAIL)}, lalu giliran selesai.`, [
    { id: 'jail-quiz-start', label: player.jailAttempts ? 'Coba soal berikutnya' : 'Mulai soal', action: { type: 'jail_quiz_start' }, tone: 'primary' },
  ]);
}

function finishJailQuestion(state: GameState, optionId: string | undefined, timedOut: boolean, rng: () => number): void {
  const result = resolveJailQuiz(state, optionId, timedOut);
  const player = current(state);
  if (result.outcome === 'correct') {
    player.jailed = false;
    player.jailAttempts = 0;
    log(state, `${player.name} menjawab kuis sejarah dengan benar dan bebas dari Lapas.`, 'success');
    movementRollDecision(state);
  } else if (result.exhausted) {
    player.jailed = false;
    player.jailAttempts = 0;
    state.pendingContext = { type: 'end_turn' };
    if (transfer(state, player.id, STATE, JAIL_QUIZ_BAIL, 'tebusan setelah tiga kesempatan kuis Lapas')) finishFlow(state, rng);
  } else jailReadyDecision(state);
}

function movementRollDecision(state: GameState): void {
  const player = current(state);
  const options: DecisionOption[] = [{ id: 'roll', label: 'Lempar 2 dadu', action: { type: 'roll' }, tone: 'primary' }];
  const heir = cardsProtected(state, player.id) ? undefined : heldCard(player, 'heir');
  if (heir) options.push({ id: 'heir', label: 'Pakai Pewaris', description: 'Lempar 3 dadu untuk melangkah lebih jauh.', action: { type: 'roll', cardId: heir } });
  state.decision = decision(player.id, 'roll', `Giliran ${player.name}`, 'Pilih lemparan gerak.', options);
}

function diceConfirmation(state: GameState): void {
  const player = current(state);
  const options: DecisionOption[] = [{ id: 'confirm', label: `Jalan ${state.dice.reduce((sum, value) => sum + value, 0)} langkah`, action: { type: 'confirm_dice' }, tone: 'primary' }];
  const dukun = cardsProtected(state, player.id) ? undefined : heldCard(player, 'dukun');
  if (dukun) {
    state.dice.forEach((_, index) => {
      for (let value = 1; value <= 6; value += 1) {
        options.push({ id: `dukun-${index}-${value}`, label: `Dadu ${index + 1}: jadikan ${value}`, action: { type: 'alter_die', cardId: dukun, index, value } });
      }
    });
  }
  state.decision = decision(player.id, 'dice', 'Konfirmasi dadu', `Hasil: ${state.dice.join(' + ')}`, options);
}

function propertyOptions(state: GameState, player: Player): DecisionOption[] {
  const tiles = getMatchTiles(state);
  const buildingsExist = tiles.some((tile) => tile.kind === 'property' && state.properties[tile.id].ownerId === player.id && state.properties[tile.id].level > 0);
  return tiles.flatMap((tile): DecisionOption[] => {
    if (tile.kind !== 'property') return [];
    const propertyState = state.properties[tile.id];
    if (propertyState.ownerId !== player.id) return [];
    if (buildingsExist && propertyState.level > 0) {
      const amount = Math.floor((propertyState.level === 2 ? tile.upgradeCost! : tile.buildCost!) * 0.5);
      return [{ id: `sell-building-${tile.id}`, label: `Jual bangunan ${tile.name} (+${formatRp(amount)})`, action: { type: 'liquidate_building', tileId: tile.id } }];
    }
    if (!buildingsExist && propertyState.level === 0) {
      return [{ id: `sell-land-${tile.id}`, label: `Jual tanah ${tile.name} (+${formatRp(Math.floor(tile.price! * 0.5))})`, action: { type: 'liquidate_property', tileId: tile.id } }];
    }
    return [];
  });
}

function debtDecision(state: GameState): void {
  const debt = state.debt!;
  const player = state.players.find((entry) => entry.id === debt.playerId)!;
  const options = propertyOptions(state, player);
  options.push({ id: 'bankrupt', label: 'Nyatakan bangkrut', description: 'Serahkan sisa uang dan aset kepada Negara.', action: { type: 'bankrupt' }, tone: 'danger' });
  state.decision = decision(player.id, 'liquidate', 'Kekurangan uang', `${player.name} harus membayar ${formatRp(debt.amount)}: ${debt.reason}`, options);
}

function transfer(state: GameState, fromId: string, toId: string, amount: number, reason: string, cardId?: string): boolean {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Nominal rupiah tidak valid.');
  const from = state.players.find((player) => player.id === fromId)!;
  if (from.cash < amount) {
    state.debt = { playerId: fromId, creditorId: toId, amount, reason, ...(cardId ? { cardId } : {}) };
    debtDecision(state);
    return false;
  }
  const recipient = toId === STATE ? undefined : state.players.find(player => player.id === toId && player.status === 'active');
  if (!Number.isSafeInteger((recipient?.cash ?? state.stateCash) + amount)) throw new Error('Saldo rupiah melampaui batas aman.');
  from.cash -= amount;
  if (toId === STATE) state.stateCash += amount;
  else {
    const recipient = state.players.find((player) => player.id === toId);
    if (recipient?.status === 'active') recipient.cash += amount;
    else state.stateCash += amount;
  }
  log(state, `${from.name} membayar ${formatRp(amount)}${toId === STATE ? ' kepada Negara' : ''} (${reason}).`, 'money');
  return true;
}

function grant(state: GameState, playerId: string, amount: number): void {
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Nominal rupiah tidak valid.');
  const player = state.players.find((entry) => entry.id === playerId)!;
  if (!Number.isSafeInteger(player.cash + amount) || !Number.isSafeInteger(state.stateCash - amount)) throw new Error('Saldo rupiah melampaui batas aman.');
  player.cash += amount;
  state.stateCash -= amount;
  log(state, `${player.name} menerima ${formatRp(amount)}.`, 'success');
}

function normalizeCardPiles(state: GameState): void {
  for (const piles of [state.decks, state.discards, state.stopDecks]) {
    const takdir = piles.takdir;
    const musibah = piles.musibah;
    piles.takdir = [
      ...takdir.filter((id) => CARD_BY_ID[id]?.deck !== 'musibah'),
      ...musibah.filter((id) => CARD_BY_ID[id]?.deck === 'takdir'),
    ];
    piles.musibah = [
      ...musibah.filter((id) => CARD_BY_ID[id]?.deck !== 'takdir'),
      ...takdir.filter((id) => CARD_BY_ID[id]?.deck === 'musibah'),
    ];
  }
}

function maybeActivateStop(state: GameState, rng: () => number): void {
  if (state.stopActive || !activePlayers(state).every((player) => player.laps >= 2)) return;
  normalizeCardPiles(state);
  state.stopActive = true;
  (['takdir', 'musibah'] as DeckKind[]).forEach((kind) => {
    state.decks[kind] = shuffle([...state.decks[kind], ...state.discards[kind], ...state.stopDecks[kind]], rng);
    state.discards[kind] = [];
    state.stopDecks[kind] = [];
  });
  log(state, 'Semua pemain aktif menyelesaikan dua putaran. Kartu STOP masuk ke dek.', 'danger');
}

function buildWindow(state: GameState): void {
  const player = current(state);
  const options: DecisionOption[] = [];
  const banned = state.buildBanTurns > 0 && !cardsProtected(state, player.id);
  if (!banned) {
    for (const tile of getMatchTiles(state)) {
      if (tile.kind !== 'property' || state.builtThisWindow.includes(tile.id)) continue;
      const owned = state.properties[tile.id];
      if (owned.ownerId !== player.id || owned.level >= 2) continue;
      const cost = owned.level === 0 ? tile.buildCost! : tile.upgradeCost!;
      if (player.cash >= cost) options.push({ id: `build-${tile.id}`, label: `${owned.level === 0 ? 'Bangun' : 'Upgrade'} ${tile.name} (${formatRp(cost)})`, action: { type: 'build', tileId: tile.id } });
    }
  }
  options.push({ id: 'finish-building', label: options.length ? 'Selesai membangun' : 'Lanjutkan', action: { type: 'finish_building' }, tone: 'primary' });
  state.decision = decision(player.id, 'building', 'Jendela pembangunan Gajian', banned ? 'Pembangunan sedang dilarang.' : 'Maksimal satu tingkat per properti pada kesempatan ini.', options);
}

function buyDecision(state: GameState, tile: Tile): void {
  const player = current(state);
  const canBuy = player.cash >= tile.price! && (state.buildBanTurns <= 0 || cardsProtected(state, player.id));
  state.decision = decision(player.id, 'buy', `Beli ${tile.name}?`, `${formatRp(tile.price!)}; sewa awal ${formatRp(tile.rents![0])}.`, [
    ...(canBuy ? [{ id: 'buy', label: `Beli ${formatRp(tile.price!)}`, action: { type: 'buy', tileId: tile.id }, tone: 'primary' as const }] : []),
    { id: 'decline', label: 'Lewati', action: { type: 'decline_buy', tileId: tile.id } },
  ]);
}

function nextToll(position: number): number {
  for (let step = 1; step < TILES.length; step += 1) {
    const candidate = (position + step) % TILES.length;
    if (TILES[candidate].kind === 'toll') return candidate;
  }
  return position;
}

function rentDecision(state: GameState): void {
  const rent = state.rent!;
  state.decision = decision(rent.playerId, 'rent', `Sewa ${rent.tileName}`, `Tanah milik ${rent.ownerName}. Bayar ${formatRp(rent.amount)} kepada ${rent.creditorName}.${rent.creditorId === STATE ? ' Sewa diterima Negara karena pemilik tidak dapat menerima sewa.' : ''}`, [
    { id: 'pay-rent', label: `Bayar sewa ${formatRp(rent.amount)}`, action: { type: 'pay_rent', tileId: rent.tileId }, tone: 'primary' },
  ]);
}

function recordLanding(state: GameState, player: Player): void {
  const tile = getMatchTiles(state)[player.position];
  const property = state.properties[tile.id];
  const owner = state.players.find(entry => entry.id === property?.ownerId);
  const description = property?.toll ? 'Jalan tol permanen: bayar Rp500.000 lalu pindah ke gerbang berikutnya.'
    : tile.kind === 'property' ? !property.ownerId ? `Tanah tersedia: ${formatRp(tile.price!)}.`
      : property.ownerId === player.id ? 'Kamu mendarat di tanahmu sendiri.'
      : `Tanah milik ${owner?.name ?? 'Negara'}. Sewa ${formatRp(tile.rents![property.level])}.`
    : tile.kind === 'takdir' || tile.kind === 'musibah' ? `Ambil satu kartu ${tile.kind === 'takdir' ? 'Takdir' : 'Musibah'}.`
    : tile.kind === 'court' ? 'Lempar dadu Pengadilan untuk mengetahui putusanmu.'
    : tile.kind === 'tax' ? 'Pajak Rp500.000 untuk setiap sertifikat yang kamu miliki.'
    : tile.kind === 'pungli' ? 'Pungli Rp1.000.000; pemilik sertifikat khusus bebas.'
    : tile.kind === 'pertamina' ? (() => {
      const liters = Math.max(1, state.dice.reduce((sum, value) => sum + value, 0));
      return `Isi bensin ${liters} liter × Rp16.000 = ${formatRp(liters * 16_000)}.`;
    })()
    : tile.kind === 'toll' ? 'Bayar tol Rp500.000 lalu pindah ke gerbang berikutnya.'
    : tile.kind === 'jail' ? 'Hanya berkunjung. Kamu tidak masuk Lapas.'
    : 'Gajian: pembangunan tersedia saat melewati petak ini searah jarum jam.';
  const entries = state.landings ??= [];
  entries.push({ id: (entries.at(-1)?.id ?? 0) + 1, turn: state.turn, playerId: player.id, tileId: tile.id, tileName: tile.name, description });
  if (entries.length > 40) entries.splice(0, entries.length - 40);
}

function resolveLanding(state: GameState, rng: () => number): void {
  const player = current(state);
  const tile = getMatchTiles(state)[player.position];
  if (!tile) return finishFlow(state, rng);
  log(state, `${player.name} tiba di ${tile.name}.`);
  if (tile.kind === 'property') {
    const propertyState = state.properties[tile.id];
    if (propertyState.toll) {
      player.position = nextToll(player.position);
      if (transfer(state, player.id, STATE, 500_000, 'jalan tol permanen')) finishFlow(state, rng);
      return;
    }
    if (propertyState.ownerId === null) {
      if (state.buildBanTurns > 0 && !cardsProtected(state, player.id)) return finishFlow(state, rng);
      buyDecision(state, tile);
      return;
    }
    if (propertyState.ownerId !== player.id) {
      const owner = state.players.find((entry) => entry.id === propertyState.ownerId);
      const creditor = !owner || owner.jailed || owner.status !== 'active' ? STATE : owner.id;
      state.rent = { playerId: player.id, tileId: tile.id, tileName: tile.name, ownerId: propertyState.ownerId, ownerName: owner?.name ?? 'Negara', creditorId: creditor, creditorName: creditor === STATE ? 'Negara' : owner!.name, amount: tile.rents![propertyState.level] };
      rentDecision(state);
      return;
    }
    return finishFlow(state, rng);
  }
  if (tile.kind === 'takdir' || tile.kind === 'musibah') return drawCard(state, tile.kind, rng);
  if (tile.kind === 'toll') {
    player.position = nextToll(player.position);
    log(state, `${player.name} berpindah satu gerbang tol tanpa memicu gerbang tujuan.`);
    if (transfer(state, player.id, STATE, 500_000, 'jalan tol')) finishFlow(state, rng);
    return;
  }
  if (tile.kind === 'tax') {
    if (taxProtected(state, player.id)) {
      return finishFlow(state, rng);
    }
    const count = Object.values(state.properties).filter((entry) => entry.ownerId === player.id).length;
    if (transfer(state, player.id, STATE, count * 500_000, `pajak ${count} sertifikat`)) finishFlow(state, rng);
    return;
  }
  if (tile.kind === 'pungli') {
    if (state.properties.bandung.ownerId === player.id) {
      log(state, `${player.name} bebas Pungli karena memiliki ${getMatchTile(state, 'bandung')!.name}.`, 'success');
      return finishFlow(state, rng);
    }
    if (transfer(state, player.id, STATE, 1_000_000, 'pungli')) finishFlow(state, rng);
    return;
  }
  if (tile.kind === 'pertamina') {
    const liters = Math.max(1, state.dice.reduce((sum, value) => sum + value, 0));
    if (transfer(state, player.id, STATE, liters * 16_000, `bensin Pertamina ${liters} liter`)) finishFlow(state, rng);
    return;
  }
  if (tile.kind === 'court') {
    state.decision = decision(player.id, 'court', 'Pengadilan', 'Dadu 1–2: masuk Lapas dan separuh uang tunai disita. Dadu 3–4: masuk Lapas dan denda Rp1.500.000. Dadu 5–6: bebas dan menerima Rp1.000.000. Dadu ini menentukan putusan, bukan jumlah langkah.', [{ id: 'court-roll', label: 'Lempar dadu Pengadilan', action: { type: 'court_roll' }, tone: 'primary' }]);
    return;
  }
  finishFlow(state, rng);
}

function recycleDeck(state: GameState, kind: DeckKind, rng: () => number): void {
  normalizeCardPiles(state);
  // Removed catalog IDs stay conserved in the same deck's discard, but can never be drawn.
  const unknown = state.decks[kind].filter((id) => !CARD_BY_ID[id]);
  state.decks[kind] = state.decks[kind].filter((id) => CARD_BY_ID[id]);
  state.discards[kind].push(...unknown);
  if (!state.decks[kind].length) {
    const recyclable = state.discards[kind].filter((id) => CARD_BY_ID[id]?.deck === kind);
    state.decks[kind] = shuffle(recyclable, rng);
    state.discards[kind] = state.discards[kind].filter((id) => !CARD_BY_ID[id]);
  }
}

function drawCard(state: GameState, kind: DeckKind, rng: () => number): void {
  recycleDeck(state, kind, rng);
  const cardId = state.decks[kind].shift();
  if (!cardId) return finishFlow(state, rng);
  const card = gameCard(state, cardId);
  state.activeCardId = cardId;
  state.lastCard = { cardId, playerId: current(state).id };
  recordFeedback(state, { kind: 'card_drawn', cardId, playerId: current(state).id });
  log(state, `${current(state).name} menarik ${card.title}.`, 'card');
  if (cardsProtected(state, current(state).id)) return discardProtectedCard(state, rng);
  const shield = kind === 'musibah' ? heldCard(current(state), 'shield') : undefined;
  if (shield) {
    state.decision = decision(current(state).id, 'card', card.title, card.text, [
      { id: 'resolve', label: 'Jalankan kartu', action: { type: 'resolve_card' }, tone: 'primary' },
      { id: 'shield', label: 'Pakai Doa Orang Tua', action: { type: 'shield_card', cardId: shield } },
    ]);
    return;
  }
  resolveActiveCard(state, rng);
}

function resolveActiveCard(state: GameState, rng: () => number): void {
  if (cardsProtected(state, current(state).id)) return discardProtectedCard(state, rng);
  const card = gameCard(state, state.activeCardId!);
  const keep = card.effects.some((effect) => effect.type === 'hold');
  if (keep) {
    const player = current(state);
    if (!player.hand.includes(card.id)) player.hand.push(card.id);
  } else state.discards[card.deck].push(card.id);
  state.queue.unshift(...card.effects.map((effect): QueuedEffect => ({ playerId: current(state).id, effect, cardId: card.id })));
  state.activeCardId = null;
  processQueue(state, rng);
}

function discardProtectedCard(state: GameState, rng: () => number): void {
  const card = gameCard(state, state.activeCardId!);
  markCardBlocked(state, current(state).id, card.id);
  state.discards[card.deck].push(card.id);
  state.activeCardId = null;
  finishFlow(state, rng);
}

function markCardBlocked(state: GameState, playerId: string, cardId: string | undefined): void {
  if (!cardId || state.lastCard?.playerId !== playerId || state.lastCard.cardId !== cardId) return;
  state.lastCard.blockedByAdmin = true;
  const events = state.events ?? [];
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.kind === 'card_drawn' && event.turn === state.turn && event.playerId === playerId && event.cardId === cardId) {
      event.blockedByAdmin = true;
      const player = state.players.find(entry => entry.id === playerId);
      const card = gameCard(state, cardId);
      if (player && card) {
        for (const entry of state.log) {
          if (entry.turn === event.turn && entry.text === `${player.name} menarik ${card.title}.`) entry.adminOnly = true;
        }
      }
      return;
    }
  }
}

function enqueueFront(state: GameState, playerId: string, effects: Effect[], cardId?: string): void {
  state.queue.unshift(...effects.map((effect) => ({ playerId, effect, ...(cardId ? { cardId } : {}) })));
}

function targetOptions(state: GameState, player: Player, effect: Extract<Effect, { type: 'steal' | 'swap_player' }>): DecisionOption[] {
  if (effect.type === 'steal') {
    return TILES
      .filter((tile) => tile.kind === 'property' && state.properties[tile.id].ownerId && ![player.id, STATE].includes(state.properties[tile.id].ownerId!) && !cardsProtected(state, state.properties[tile.id].ownerId!))
      .map((tile) => ({ id: tile.id, label: `Ambil ${tile.name}`, action: { type: 'select_target', tileId: tile.id } }));
  }
  return activePlayers(state)
    .filter((entry) => entry.id !== player.id && !cardsProtected(state, entry.id) && entry.bekasiReturn === null && Number.isInteger(entry.position) && entry.position >= 0 && entry.position < TILES.length)
    .map((entry) => ({ id: entry.id, label: entry.name, action: { type: 'select_target', playerId: entry.id } }));
}

function refreshPendingTarget(state: GameState, rng: () => number): void {
  if (state.pendingContext?.type !== 'target') return;
  const effect = state.pendingContext.effect;
  if (!effect || (effect.type !== 'steal' && effect.type !== 'swap_player')) return;
  const player = state.players.find((entry) => entry.id === state.decision.playerId);
  if (!player || player.status !== 'active') {
    state.pendingContext = null;
    return finishFlow(state, rng);
  }
  const options = targetOptions(state, player, effect);
  if (!options.length) {
    state.pendingContext = null;
    return processQueue(state, rng);
  }
  state.decision.options = options;
}

function processQueue(state: GameState, rng: () => number): void {
  while (state.queue.length) {
    const queued = state.queue.shift()!;
    const player = state.players.find((entry) => entry.id === queued.playerId);
    if (!player || player.status !== 'active') continue;
    const effect = queued.effect;
    const cardId = queued.cardId ?? state.lastCard?.cardId;
    if (cardsProtected(state, player.id)) continue;
    if (effect.type === 'gain') {
      if (effect.from === 'each') {
        const payers = activePlayers(state).filter((entry) => entry.id !== player.id && !cardsProtected(state, entry.id));
        state.queue.unshift(...payers.map((payer) => ({ playerId: payer.id, effect: { type: 'pay', amount: effect.amount, to: 'player', playerId: player.id } as Effect, ...(cardId ? { cardId } : {}) })));
      } else grant(state, player.id, effect.amount);
      continue;
    }
    if (effect.type === 'pay') {
      if (effect.to === 'each') {
        const recipients = activePlayers(state).filter((entry) => entry.id !== player.id && !cardsProtected(state, entry.id));
        enqueueFront(state, player.id, recipients.map((recipient) => ({ type: 'pay', amount: effect.amount, to: 'player', playerId: recipient.id })), cardId);
        continue;
      }
      const recipient = effect.to === 'player' && effect.playerId ? effect.playerId : STATE;
      if (recipient !== STATE && cardsProtected(state, recipient)) continue;
      if (!transfer(state, player.id, recipient, effect.amount, gameCard(state, cardId ?? '')?.title ?? 'efek kartu', cardId)) return;
      continue;
    }
    if (effect.type === 'pay_percent') {
      transfer(state, player.id, STATE, Math.floor(player.cash * effect.percent / 100), 'persentase uang tunai', cardId);
      continue;
    }
    if (effect.type === 'skip') { player.skipTurns += effect.turns; continue; }
    if (effect.type === 'hold') {
      const id = state.lastCard?.cardId;
      if (id && !player.hand.includes(id)) player.hand.push(id);
      continue;
    }
    if (effect.type === 'reverse') { state.direction = -1; state.reverseTurns = activePlayers(state).length * effect.rounds; continue; }
    if (effect.type === 'build_ban') { state.buildBanTurns = Math.max(state.buildBanTurns, activePlayers(state).length * effect.rounds); continue; }
    if (effect.type === 'move') {
      const target = effect.target === 'nearest_toll' ? nextToll(player.position) : TILES.findIndex((tile) => tile.id === effect.target);
      if (target >= 0) player.position = target;
      if (effect.resolve && player.id === current(state).id) {
        if (effect.target === 'pertamina') recordLanding(state, player);
        return resolveLanding(state, rng);
      }
      continue;
    }
    if (effect.type === 'bekasi') { player.bekasiReturn = player.position; player.position = -1; player.skipTurns += 1; continue; }
    if (effect.type === 'swap_positions') {
      const living = activePlayers(state).filter(entry => !cardsProtected(state, entry.id) && entry.bekasiReturn === null && Number.isInteger(entry.position) && entry.position >= 0 && entry.position < TILES.length);
      const positions = living.map((entry) => entry.position);
      living.forEach((entry, index) => { entry.position = positions[(index + 1) % positions.length]; });
      continue;
    }
    if (effect.type === 'seize') {
      let candidates = getMatchTiles(state).filter((tile) => tile.kind === 'property' && state.properties[tile.id].ownerId && !cardsProtected(state, state.properties[tile.id].ownerId!) && (effect.scope === 'all' || state.properties[tile.id].ownerId === player.id));
      if (effect.which === 'empty') candidates = candidates.filter((tile) => state.properties[tile.id].level === 0);
      if (effect.which === 'most_expensive' && candidates.length) candidates = [candidates.sort((a, b) => b.price! - a.price!)[0]];
      for (const tile of candidates) { state.properties[tile.id] = { ownerId: STATE, level: 0, toll: Boolean(effect.toll) }; }
      continue;
    }
    if (effect.type === 'choice') {
      state.pendingContext = { type: 'choice', effect, ...(cardId ? { cardId } : {}) };
      state.decision = decision(player.id, 'choice', gameCard(state, state.lastCard?.cardId ?? '')?.title ?? 'Pilih efek', 'Pilih satu opsi.', effect.options.map((option) => ({ id: option.id, label: option.label, description: option.description, action: { type: 'choose', optionId: option.id }, tone: 'primary' })));
      return;
    }
    if (effect.type === 'roll') {
      state.pendingContext = { type: 'card_roll', effect, cardId };
      state.decision = decision(player.id, 'roll', 'Lempar dadu kartu', 'Hasil menentukan efek kartu.', [{ id: 'effect-roll', label: 'Lempar 1 dadu', action: { type: 'effect_roll' }, tone: 'primary' }]);
      return;
    }
    if (effect.type === 'steal' || effect.type === 'swap_player') {
      const options = targetOptions(state, player, effect);
      if (!options.length) continue;
      state.pendingContext = { type: 'target', effect, ...(cardId ? { cardId } : {}) };
      state.decision = decision(player.id, 'target', effect.type === 'steal' ? 'Pilih sertifikat' : 'Pilih pemain', 'Efek hanya dapat diputuskan oleh penarik kartu.', options);
      return;
    }
    if (effect.type === 'free_build' || effect.type === 'remove_house') {
      const options = TILES.filter((tile) => {
        if (tile.kind !== 'property' || state.properties[tile.id].ownerId !== player.id) return false;
        if (effect.type === 'free_build') {
          if (effect.level === 1) return state.properties[tile.id].level === 0;
          return state.lastCard?.cardId === 'bedah-rumah' ? state.properties[tile.id].level === 1 : state.properties[tile.id].level < 2;
        }
        return state.properties[tile.id].level > 0;
      }).map((tile) => ({ id: tile.id, label: tile.name, action: { type: 'select_property', tileId: tile.id } }));
      if (!options.length) continue;
      state.pendingContext = { type: effect.type === 'free_build' ? 'free_build' : 'remove_house', effect, ...(cardId ? { cardId } : {}) };
      state.decision = decision(player.id, 'target', effect.type === 'free_build' ? 'Pilih properti untuk upgrade gratis' : 'Pilih bangunan yang dikembalikan', 'Pilih satu properti milikmu.', options);
      return;
    }
  }
  finishFlow(state, rng);
}

function finishFlow(state: GameState, rng: () => number): void {
  if (state.debt) return debtDecision(state);
  if (state.queue.length) return processQueue(state, rng);
  if (current(state).status !== 'active') return advanceTurn(state);
  state.pendingDoubles = false;
  advanceTurn(state);
}

function advanceTurn(state: GameState): void {
  // Each skipped player still spends one scheduled turn and advances global timers.
  // Iterate so long skip stacks cannot overflow the call stack.
  do {
    if (state.reverseTurns > 0 && --state.reverseTurns === 0) state.direction = 1;
    if (state.buildBanTurns > 0) state.buildBanTurns -= 1;
    state.dice = [];
    state.pendingMove = 0;
    state.pendingDoubles = false;
    state.pendingContext = null;
    state.builtThisWindow = [];
    state.activeCardId = null;
    delete state.jailQuiz;
    delete state.rent;
    const living = activePlayers(state);
    if (living.length <= 1) {
      if (state.adminAbuse) {
        for (const id of Object.keys(state.adminAbuse.effects)) if (!living.some(player => player.id === id)) delete state.adminAbuse.effects[id];
      }
      state.status = 'finished';
      state.winnerId = living[0]?.id ?? null;
      state.decision = decision(state.winnerId ?? state.players[0].id, 'end', 'Permainan selesai', living[0] ? `Negara juara pertama; ${living[0].name} bertahan di peringkat kedua.` : 'Semua pemain bangkrut.', []);
      return;
    }
    const oldIndex = state.turnIndex;
    do state.turnIndex = (state.turnIndex + 1) % state.players.length;
    while (state.players[state.turnIndex].status !== 'active');
    state.turn += 1;
    if (state.turnIndex <= oldIndex) state.round += 1;
  } while (consumeSkippedTurn(state));
  rollDecision(state);
}

function settleDebtIfPossible(state: GameState, rng: () => number): void {
  const debt = state.debt!;
  const player = state.players.find((entry) => entry.id === debt.playerId)!;
  if (player.cash < debt.amount) return debtDecision(state);
  state.debt = null;
  transfer(state, player.id, debt.creditorId, debt.amount, debt.reason, debt.cardId);
  if (state.pendingContext?.type === 'end_turn') { state.pendingContext = null; return finishFlow(state, rng); }
  finishFlow(state, rng);
}

/** Rebuild only the waiting decision; never replay a tile, dice, or completed effect. */
function refreshAdminDecision(state: GameState, rng: () => number): void {
  if (state.debt) {
    const debt = state.debt;
    if (debt.cardId && (cardsProtected(state, debt.playerId) || cardsProtected(state, debt.creditorId))) {
      if (cardsProtected(state, debt.playerId)) markCardBlocked(state, debt.playerId, debt.cardId);
      if (cardsProtected(state, debt.creditorId)) markCardBlocked(state, debt.creditorId, debt.cardId);
      state.debt = null;
      return finishFlow(state, rng);
    }
    return settleDebtIfPossible(state, rng);
  }
  if (state.activeCardId && state.decision.kind === 'card' && cardsProtected(state, state.decision.playerId)) return discardProtectedCard(state, rng);
  if (state.pendingContext && ['choice', 'card_roll', 'target', 'free_build', 'remove_house'].includes(state.pendingContext.type) && cardsProtected(state, state.decision.playerId)) {
    markCardBlocked(state, state.decision.playerId, state.pendingContext.cardId ?? state.lastCard?.cardId);
    state.pendingContext = null;
    return finishFlow(state, rng);
  }
  if (state.pendingContext?.type === 'target') return refreshPendingTarget(state, rng);
  if (state.decision.kind === 'building') return buildWindow(state);
  if (state.decision.kind === 'buy') {
    const tile = getMatchTiles(state)[current(state).position];
    if (tile?.kind === 'property') buyDecision(state, tile);
  } else if (state.decision.kind === 'dice') diceConfirmation(state);
  else if (state.decision.kind === 'roll' && state.decision.options.some(option => option.action.type === 'roll')) movementRollDecision(state);
}

/** Server authorization is required before calling; participant/rule checks also run here. */
export function applyAdminAbuseAction(input: GameState, actorId: string, value: AdminAbuseAction, rng: () => number = Math.random): GameState {
  const action = parseAdminAbuseAction(value);
  if (input.status !== 'playing') throw new Error('Permainan sudah selesai.');
  const actor = input.players.find(player => player.id === actorId && player.status === 'active');
  if (!actor) throw new Error('Hanya pemain aktif dalam pertandingan ini dapat memakai Admin Abuse.');
  if (action.type !== 'toggle' && !input.adminAbuse?.enabled) throw new Error('Mode Admin Abuse belum aktif.');
  const target = action.type === 'toggle' ? undefined : input.players.find(player => player.id === action.playerId && player.status === 'active');
  if (action.type !== 'toggle' && !target) throw new Error('Target Admin Abuse harus pemain aktif dalam pertandingan ini.');
  const state = clone(input);
  const mode = state.adminAbuse ??= { enabled: false, used: false, activatedBy: actorId, effects: {}, history: [] };
  let text: string;
  if (action.type === 'toggle') {
    if (action.enabled && !mode.enabled) mode.activatedBy = actorId;
    mode.enabled = action.enabled;
    mode.used ||= action.enabled;
    if (!action.enabled) mode.effects = {};
    text = `${actor.name} ${action.enabled ? 'mengaktifkan' : 'menonaktifkan'} Admin Abuse.`;
  } else {
    mode.used = true;
    const player = state.players.find(entry => entry.id === target!.id)!;
    if (action.type === 'add_cash' || action.type === 'remove_cash') {
      const delta = action.type === 'add_cash' ? action.amount : -Math.min(action.amount, player.cash);
      if (!Number.isSafeInteger(player.cash + delta) || !Number.isSafeInteger(state.stateCash - delta)) throw new Error('Saldo rupiah melampaui batas aman.');
      player.cash += delta;
      state.stateCash -= delta;
      text = `Admin Abuse: ${actor.name} ${delta >= 0 ? 'menambah' : 'mengurangi'} ${formatRp(Math.abs(delta))} ${delta >= 0 ? 'kepada' : 'dari'} ${player.name}.`;
    } else if (action.type === 'protect_tax' || action.type === 'protect_cards') {
      const effects = mode.effects[player.id] ??= {};
      if (action.type === 'protect_tax') effects.taxUntilLap = player.laps + 1;
      else effects.cardsUntilLap = player.laps + 1;
      text = `Admin Abuse: ${actor.name} memberi ${player.name} ${action.type === 'protect_tax' ? 'bebas pajak' : 'kekebalan semua kartu'} sampai melewati Gajian searah jarum jam.`;
    } else if (action.type === 'rig_dice') {
      (mode.effects[player.id] ??= {}).nextDice = { context: action.context, values: [...action.values] };
      text = `Admin Abuse: ${actor.name} mengatur dadu ${action.context} berikutnya untuk ${player.name}: ${action.values.join(' + ')}.`;
    } else if (action.type === 'release_jail') {
      player.jailed = false;
      player.jailAttempts = 0;
      if (state.jailQuiz?.playerId === player.id) delete state.jailQuiz;
      if (state.jailQuizResult?.playerId === player.id) delete state.jailQuizResult;
      delete state.jailQuizResults?.[player.id];
      text = `Admin Abuse: ${actor.name} membebaskan ${player.name} dari Lapas.`;
    } else if (action.type === 'skip_turn') {
      if (!Number.isSafeInteger(player.skipTurns + 1)) throw new Error('Jumlah giliran terlewat tidak valid.');
      player.skipTurns += 1;
      text = `Admin Abuse: ${actor.name} menambahkan satu giliran terlewat kepada ${player.name}.`;
    } else {
      delete mode.effects[player.id];
      text = `Admin Abuse: ${actor.name} menghapus perlindungan dan dadu terjadwal ${player.name}.`;
    }
  }
  mode.history.push({ id: (mode.history.at(-1)?.id ?? 0) + 1, turn: state.turn, actorId, action: clone(action), text });
  if (mode.history.length > 50) mode.history.splice(0, mode.history.length - 50);
  if (action.type === 'release_jail') {
    if (['jail', 'quiz'].includes(state.decision.kind) && state.decision.playerId === target!.id && current(state).id === target!.id) movementRollDecision(state);
  } else if (action.type !== 'skip_turn' && action.type !== 'rig_dice' && action.type !== 'protect_tax') refreshAdminDecision(state, rng);
  state.version = input.version + 1;
  return state;
}

function movePhysical(state: GameState, player: Player, movement: number, direction: 1 | -1, rng: () => number): void {
  const old = player.position;
  const raw = old + movement * direction;
  player.position = ((raw % TILES.length) + TILES.length) % TILES.length;
  recordLanding(state, player);
  const wraps = direction === 1 && old >= 0 && old < TILES.length ? Math.floor(raw / TILES.length) : 0;
  if (wraps > 0) {
    player.laps += wraps;
    expireLapProtection(state, player.id);
    grant(state, player.id, SALARY * wraps);
    maybeActivateStop(state, rng);
    state.builtThisWindow = [];
    buildWindow(state);
  } else resolveLanding(state, rng);
}

export function createGame(players: PlayerSeed[], rng: () => number = Math.random, cardCopies: CardCopies = {}, options: CreateGameOptions = {}): GameState {
  if (players.length < 2 || players.length > 5) throw new Error('Permainan membutuhkan 2–5 pemain.');
  if (new Set(players.map((player) => player.id)).size !== players.length) throw new Error('ID pemain harus unik.');
  const properties: Record<string, PropertyState> = Object.fromEntries(TILES.filter((tile) => tile.kind === 'property').map((tile) => [tile.id, { ownerId: null, level: 0, toll: false }]));
  const normal = (kind: DeckKind) => CARDS.filter((card) => card.deck === kind && !card.stop).map((card) => card.id);
  const stops = (kind: DeckKind) => CARDS.filter((card) => card.deck === kind && card.stop).map((card) => card.id);
  const state: GameState = {
    cardCopies: Object.fromEntries(Object.entries(cardCopies).filter(([id]) => Object.hasOwn(CARD_BY_ID, id)).map(([id, copy]) => [id, editorialCopy(copy)])),
    ruleset: 'adaptasi-2026.10', version: 0, status: 'playing',
    players: players.map((seed) => ({ ...seed, cash: START_CASH, position: 0, laps: 0, status: 'active', jailed: false, jailAttempts: 0, bekasiReturn: null, skipTurns: 0, hand: [] })),
    turnIndex: 0, turn: 1, round: 1, stateCash: 0, properties,
    decks: { takdir: shuffle(normal('takdir'), rng), musibah: shuffle(normal('musibah'), rng) },
    discards: { takdir: [], musibah: [] }, stopDecks: { takdir: shuffle(stops('takdir'), rng), musibah: shuffle(stops('musibah'), rng) }, stopActive: false,
    direction: 1, reverseTurns: 0, buildBanTurns: 0, dice: [],
    decision: decision(players[0].id, 'roll', '', '', []), queue: [], log: [], events: [], lastCard: null,
    pendingMove: 0, pendingDoubles: false, activeCardId: null, pendingContext: null, builtThisWindow: [], debt: null,
    winnerId: null, eliminated: [],
  };
  if (options.randomizePropertyEconomy) Object.assign(state, createPropertyMarket(rng));
  log(state, `Permainan dimulai. ${players[0].name} mendapat giliran pertama.`);
  rollDecision(state);
  return state;
}

function sameAction(left: GameAction, right: GameAction): boolean {
  return left.type === right.type && left.tileId === right.tileId && left.cardId === right.cardId && left.playerId === right.playerId && left.optionId === right.optionId && left.index === right.index && left.value === right.value;
}

/** Resume completed-turn and forced-skip checkpoints stored by earlier engines. */
export function resumeGameFlow(input: GameState, rng: () => number = Math.random, now: number = Date.now()): GameState {
  if (jailQuizExpired(input, now)) {
    const state = clone(input);
    finishJailQuestion(state, undefined, true, rng);
    state.version = input.version + 1;
    return state;
  }
  if (input.status === 'playing' && current(input).jailed && input.decision.kind === 'jail' && input.decision.playerId === current(input).id && input.decision.options.some(option => ['jail_roll', 'jail_pay'].includes(option.action.type))) {
    const state = clone(input);
    jailReadyDecision(state);
    state.version = input.version + 1;
    return state;
  }
  if (input.status !== 'playing' || input.decision.kind !== 'end' || input.decision.playerId !== current(input).id || input.decision.options.length !== 1) return input;
  const action = input.decision.options[0].action.type;
  const skipped = action === 'skip_turn' && !input.debt && !input.queue.length && !input.pendingContext && !input.activeCardId && (current(input).skipTurns > 0 || current(input).bekasiReturn !== null);
  if (action !== 'end_turn' && !skipped) return input;
  const state = clone(input);
  if (skipped) {
    consumeSkippedTurn(state);
    advanceTurn(state);
  } else finishFlow(state, rng);
  state.version = input.version + 1;
  return state;
}

export function applyGameAction(input: GameState, playerId: string, action: GameAction, rng: () => number = Math.random, now: number = Date.now()): GameState {
  if (input.status !== 'playing') throw new Error('Permainan sudah selesai.');
  if (action.type === 'resign') {
    const state = clone(input);
    const actor = state.players.find((player) => player.id === playerId);
    if (!actor || actor.status !== 'active') throw new Error('Hanya pemain aktif yang dapat mengundurkan diri.');
    const wasCurrent = actor.id === current(state).id;
    if (state.rent?.playerId === actor.id) delete state.rent;
    else if (state.rent?.creditorId === actor.id) {
      state.rent.creditorId = STATE;
      state.rent.creditorName = 'Negara';
      rentDecision(state);
    }
    if (state.jailQuiz?.playerId === actor.id) delete state.jailQuiz;
    if (state.jailQuizResult?.playerId === actor.id) delete state.jailQuizResult;
    delete state.jailQuizResults?.[actor.id];
    const ownedDecision = state.decision.playerId === actor.id;
    if (state.debt?.playerId === actor.id) {
      const creditor = state.debt.creditorId === STATE ? undefined : state.players.find((entry) => entry.id === state.debt!.creditorId);
      if (creditor?.status === 'active') creditor.cash += actor.cash;
      else state.stateCash += actor.cash;
      state.debt = null;
    } else {
      if (state.debt?.creditorId === actor.id) state.debt.creditorId = STATE;
      state.stateCash += actor.cash;
    }
    actor.cash = 0;
    actor.status = 'bankrupt';
    if (state.adminAbuse) delete state.adminAbuse.effects[actor.id];
    actor.hand.forEach((id) => state.discards[CARD_BY_ID[id].deck].push(id));
    actor.hand = [];
    for (const propertyState of Object.values(state.properties)) if (propertyState.ownerId === actor.id) propertyState.ownerId = STATE;
    state.queue = state.queue.filter((entry) => entry.playerId !== actor.id);
    state.eliminated.push(actor.id);
    log(state, `${actor.name} mengundurkan diri.`, 'danger');
    if (wasCurrent && ownedDecision) {
      if (state.activeCardId) {
        const card = CARD_BY_ID[state.activeCardId];
        if (card) state.discards[card.deck].push(card.id);
        state.activeCardId = null;
      }
      state.pendingContext = null;
      finishFlow(state, rng);
    } else if (ownedDecision) {
      state.pendingContext = null;
      finishFlow(state, rng);
    } else if (state.pendingContext?.type === 'target') refreshPendingTarget(state, rng);
    else if (activePlayers(state).length <= 1) advanceTurn(state);
    state.version = input.version + 1;
    return state;
  }
  if (input.decision.playerId !== playerId) throw new Error('Bukan giliran atau keputusan pemain ini.');
  if (jailQuizExpired(input, now)) return resumeGameFlow(input, rng, now);
  if (action.type === 'jail_quiz_timeout') {
    if (!input.jailQuiz || input.jailQuiz.id !== action.optionId) throw new Error('Soal Lapas sudah tidak aktif.');
    return input;
  }
  if (!input.decision.options.some((option) => sameAction(option.action, action))) throw new Error('Aksi tidak tersedia pada keputusan saat ini.');
  const state = clone(input);
  const actor = state.players.find((player) => player.id === playerId)!;
  if (action.cardId && cardsProtected(state, actor.id)) throw new Error('Kartu tersimpan tidak dapat digunakan selama kebal semua kartu.');

  if (action.type === 'jail_quiz_start') {
    startJailQuiz(state, rng, now);
  } else if (action.type === 'jail_quiz_answer') {
    finishJailQuestion(state, action.optionId, false, rng);
  } else if (action.type === 'roll') {
    if (action.cardId) { actor.hand.splice(actor.hand.indexOf(action.cardId), 1); state.discards.takdir.push(action.cardId); }
    state.dice = rollDice(state, actor.id, 'movement', action.cardId ? 3 : 2, rng);
    diceConfirmation(state);
  } else if (action.type === 'alter_die' || action.type === 'set_die') {
    actor.hand.splice(actor.hand.indexOf(action.cardId!), 1); state.discards.takdir.push(action.cardId!);
    state.dice[action.index!] = action.value!;
    diceConfirmation(state);
  } else if (action.type === 'confirm_dice') {
    const movement = state.dice.reduce((sum, value) => sum + value, 0);
    state.pendingDoubles = state.dice[0] === state.dice[1];
    movePhysical(state, actor, movement, movementDirection(state, actor.id), rng);
  } else if (action.type === 'build') {
    const tile = getMatchTile(state, action.tileId!)!; const owned = state.properties[tile.id]; const cost = owned.level === 0 ? tile.buildCost! : tile.upgradeCost!;
    if (tile.kind !== 'property' || owned.ownerId !== actor.id || owned.level >= 2 || state.builtThisWindow.includes(tile.id) || actor.cash < cost || state.buildBanTurns > 0 && !cardsProtected(state, actor.id)) throw new Error('Pembangunan sudah tidak tersedia.');
    actor.cash -= cost; state.stateCash += cost; owned.level += 1 as 1; state.builtThisWindow.push(tile.id); log(state, `${actor.name} membangun di ${tile.name} seharga ${formatRp(cost)}.`, 'money'); buildWindow(state);
  } else if (action.type === 'finish_building') resolveLanding(state, rng);
  else if (action.type === 'buy') {
    const tile = getMatchTile(state, action.tileId!)!;
    if (tile.kind !== 'property' || state.properties[tile.id].ownerId !== null || state.properties[tile.id].toll || actor.cash < tile.price! || state.buildBanTurns > 0 && !cardsProtected(state, actor.id)) throw new Error('Pembelian sudah tidak tersedia.');
    actor.cash -= tile.price!; state.stateCash += tile.price!; state.properties[tile.id].ownerId = actor.id; log(state, `${actor.name} membeli ${tile.name}.`, 'success'); finishFlow(state, rng);
  } else if (action.type === 'decline_buy') finishFlow(state, rng);
  else if (action.type === 'pay_rent') {
    const rent = state.rent;
    if (!rent || rent.playerId !== actor.id || rent.tileId !== action.tileId) throw new Error('Tagihan sewa sudah tidak tersedia.');
    delete state.rent;
    if (transfer(state, actor.id, rent.creditorId, rent.amount, `sewa ${rent.tileName}`)) finishFlow(state, rng);
  } else if (action.type === 'court_roll') {
    const [value] = rollDice(state, actor.id, 'court', 1, rng); state.dice = [value];
    const seized = Math.floor(actor.cash / 2);
    const outcome = value >= 5 ? 'Bebas dari Pengadilan. Terima Rp1.000.000.' : value >= 3 ? 'Masuk Lapas. Bayar denda Rp1.500.000.' : `Masuk Lapas. Separuh uang tunai disita: ${formatRp(seized)}.`;
    recordFeedback(state, { kind: 'dice_rolled', context: 'court', playerId: actor.id, values: [value], outcome });
    if (value >= 5) { grant(state, actor.id, 1_000_000); finishFlow(state, rng); }
    else if (value >= 3) { actor.jailed = true; actor.jailAttempts = 0; actor.position = JAIL_INDEX; if (transfer(state, actor.id, STATE, 1_500_000, 'denda Pengadilan')) finishFlow(state, rng); }
    else { actor.jailed = true; actor.jailAttempts = 0; actor.position = JAIL_INDEX; transfer(state, actor.id, STATE, seized, 'penyitaan Pengadilan'); finishFlow(state, rng); }
  } else if (action.type === 'resolve_card') resolveActiveCard(state, rng);
  else if (action.type === 'shield_card') {
    actor.hand.splice(actor.hand.indexOf(action.cardId!), 1); state.discards.takdir.push(action.cardId!); const card = gameCard(state, state.activeCardId!)!; state.discards[card.deck].push(card.id); state.activeCardId = null; log(state, `${actor.name} membatalkan ${card.title} dengan Doa Orang Tua.`, 'success'); finishFlow(state, rng);
  } else if (action.type === 'effect_roll') {
    const [value] = rollDice(state, actor.id, 'card', 1, rng); const effect = state.pendingContext!.effect as Extract<Effect,{type:'roll'}>; const outcome = effect.outcomes.find((entry) => entry.values.includes(value))!;
    const cardId = state.pendingContext?.cardId ?? state.lastCard?.cardId;
    recordFeedback(state, { kind: 'dice_rolled', context: 'card', playerId: actor.id, values: [value], ...(cardId ? { cardId } : {}), outcome: outcome.text });
    state.lastCard = state.lastCard ? { ...state.lastCard, die: value, outcome: outcome.text } : null; state.pendingContext = null; enqueueFront(state, actor.id, outcome.effects, cardId); processQueue(state, rng);
  } else if (action.type === 'choose') {
    const effect = state.pendingContext!.effect as Extract<Effect,{type:'choice'}>; const option = effect.options.find((entry) => entry.id === action.optionId)!; const cardId = state.pendingContext?.cardId ?? state.lastCard?.cardId; state.pendingContext = null; enqueueFront(state, actor.id, option.effects, cardId); processQueue(state, rng);
  } else if (action.type === 'select_target') {
    const effect = state.pendingContext!.effect!; state.pendingContext = null;
    if (effect.type === 'steal') {
      const ownerId = state.properties[action.tileId!]?.ownerId;
      if (!ownerId || ownerId === STATE || ownerId === actor.id || cardsProtected(state, ownerId)) throw new Error('Target Sengketa sudah tidak valid.');
      state.properties[action.tileId!].ownerId = actor.id;
    }
    else if (effect.type === 'swap_player') {
      const target = state.players.find((entry) => entry.id === action.playerId)!;
      if (!target || target.status !== 'active' || target.id === actor.id || cardsProtected(state, target.id) || target.bekasiReturn !== null || !Number.isInteger(target.position) || target.position < 0 || target.position >= TILES.length) throw new Error('Target pemain sudah tidak valid.');
      [actor.position, target.position] = [target.position, actor.position];
      if (actor.id === current(state).id) { resolveLanding(state, rng); state.version = input.version + 1; return state; }
    }
    processQueue(state, rng);
  } else if (action.type === 'select_property') {
    const effect = state.pendingContext!.effect!; const propertyState = state.properties[action.tileId!]; state.pendingContext = null;
    if (effect.type === 'free_build') propertyState.level = effect.level;
    else if (effect.type === 'remove_house') propertyState.level = Math.max(0, propertyState.level - 1) as 0|1;
    processQueue(state, rng);
  } else if (action.type === 'liquidate_building') {
    const tile = getMatchTile(state, action.tileId!)!; const propertyState = state.properties[tile.id]; const amount = Math.floor((propertyState.level === 2 ? tile.upgradeCost! : tile.buildCost!) * 0.5); propertyState.level -= 1 as 1; actor.cash += amount; state.stateCash -= amount; settleDebtIfPossible(state, rng);
  } else if (action.type === 'liquidate_property') {
    const tile = getMatchTile(state, action.tileId!)!; actor.cash += Math.floor(tile.price! * 0.5); state.stateCash -= Math.floor(tile.price! * 0.5); state.properties[tile.id] = { ownerId: STATE, level: 0, toll: false }; settleDebtIfPossible(state, rng);
  } else if (action.type === 'bankrupt') {
    const debt = state.debt!; const creditor = debt.creditorId === STATE ? undefined : state.players.find((entry) => entry.id === debt.creditorId);
    if (creditor?.status === 'active') creditor.cash += actor.cash; else state.stateCash += actor.cash; actor.cash = 0; actor.status = 'bankrupt'; actor.hand.forEach((id) => state.discards[CARD_BY_ID[id].deck].push(id)); actor.hand = [];
    if (state.adminAbuse) delete state.adminAbuse.effects[actor.id];
    for (const propertyState of Object.values(state.properties)) if (propertyState.ownerId === actor.id) propertyState.ownerId = STATE;
    state.eliminated.push(actor.id); state.debt = null; state.queue = state.queue.filter((entry) => entry.playerId !== actor.id); log(state, `${actor.name} bangkrut.`, 'danger');
    finishFlow(state, rng);
  } else if (action.type === 'jail_pay') {
    actor.jailed = false; actor.jailAttempts = 0; state.pendingContext = { type: 'end_turn' }; if (transfer(state, actor.id, STATE, 1_500_000, 'jaminan keluar Lapas')) finishFlow(state, rng);
  } else if (action.type === 'jail_roll') {
    state.dice = rollDice(state, actor.id, 'jail', 2, rng);
    const doubles = state.dice[0] === state.dice[1];
    const outcome = doubles ? 'Dadu kembar. Keluar dari Lapas dan bergerak.' : actor.jailAttempts >= 2 ? 'Percobaan ketiga gagal. Keluar dari Lapas dengan jaminan wajib Rp1.500.000.' : 'Belum mendapat dadu kembar. Tetap di Lapas.';
    recordFeedback(state, { kind: 'dice_rolled', context: 'jail', playerId: actor.id, values: [...state.dice], outcome });
    if (doubles) { actor.jailed = false; actor.jailAttempts = 0; state.pendingDoubles = true; movePhysical(state, actor, state.dice[0] + state.dice[1], 1, rng); }
    else { actor.jailAttempts += 1; if (actor.jailAttempts >= 3) { actor.jailed = false; actor.jailAttempts = 0; state.pendingContext = { type: 'end_turn' }; if (transfer(state, actor.id, STATE, 1_500_000, 'jaminan wajib setelah tiga percobaan')) finishFlow(state, rng); } else finishFlow(state, rng); }
  } else if (action.type === 'skip_turn') {
    consumeSkippedTurn(state); advanceTurn(state);
  } else if (action.type === 'end_turn') finishFlow(state, rng);

  state.version = input.version + 1;
  return state;
}

export interface GameViewOptions { includeAdminAbuse?: boolean; now?: number }

type FeedbackSource = Pick<GameState, 'events' | 'lastCard' | 'cardCopies' | 'log'> & { players: Pick<Player, 'id' | 'name'>[] };

function ordinaryFeedback(state: FeedbackSource): { events: GameFeedbackEvent[]; lastCard: GameState['lastCard']; log: GameState['log'] } {
  const events = state.events ?? [];
  const blocked = events.filter((event): event is Extract<GameFeedbackEvent, { kind: 'card_drawn' }> => event.kind === 'card_drawn' && event.blockedByAdmin === true);
  const hiddenLogs = new Set<string>();
  for (const event of blocked) {
    const player = state.players.find((entry) => entry.id === event.playerId);
    const base = CARD_BY_ID[event.cardId];
    const card = base ? withCardCopy(base, state.cardCopies?.[event.cardId]) : undefined;
    if (player && card) hiddenLogs.add(`${event.turn}:${player.name} menarik ${card.title}.`);
  }
  const lastCard = lastCardWasBlocked(state.lastCard, events)
    ? null
    : clone(state.lastCard);
  if (lastCard) delete lastCard.blockedByAdmin;
  return {
    events: clone(events.filter((event) => event.kind !== 'card_drawn' || event.blockedByAdmin !== true)).map(event => {
      if (event.kind === 'card_drawn') delete event.blockedByAdmin;
      return event;
    }),
    lastCard,
    log: clone(state.log.filter((entry) => entry.adminOnly !== true && !/admin abuse/i.test(entry.text) && !hiddenLogs.has(`${entry.turn}:${entry.text}`))).map(entry => {
      delete entry.adminOnly;
      return entry;
    }),
  };
}

/** Removes privileged match metadata from a previously saved browser projection. */
export function redactAdminAbuseFromGameView(view: GameView): GameView {
  const redacted = clone(view);
  redacted.movementDirections ??= Object.fromEntries(redacted.players.map((player) => [player.id, movementDirection(redacted, player.id)]));
  delete redacted.adminAbuse;
  return Object.assign(redacted, ordinaryFeedback(redacted));
}

function projectGameView(state: GameState, viewer: Player | undefined, options: GameViewOptions): GameView {
  const visibleDecision = viewer && state.decision.playerId === viewer.id
    ? clone(state.decision)
    : { ...clone(state.decision), options: [] };
  if (visibleDecision.kind === 'quiz' && state.decision.playerId !== viewer?.id) {
    visibleDecision.description = 'Pemain sedang menjawab kuis sejarah Indonesia, 10 detik per soal.';
  }
  const quiz = viewer ? jailQuizView(state, viewer.id, options.now ?? Date.now()) : undefined;
  const quizResult = viewer
    ? state.jailQuizResults?.[viewer.id] ?? (state.jailQuizResult?.playerId === viewer.id ? state.jailQuizResult : undefined)
    : undefined;
  const feedback = options.includeAdminAbuse
    ? { events: clone(state.events ?? []), lastCard: clone(state.lastCard), log: clone(state.log) }
    : ordinaryFeedback(state);
  return {
    ruleset: state.ruleset, version: state.version, status: state.status,
    cardCopies: clone(state.cardCopies ?? {}),
    ...(state.rent ? { rent: clone(state.rent) } : {}),
    ...(state.landings ? { landings: clone(state.landings) } : {}),
    ...(options.includeAdminAbuse && state.adminAbuse !== undefined ? { adminAbuse: clone(state.adminAbuse) } : {}),
    movementDirections: Object.fromEntries(state.players.map((player) => [player.id, movementDirection(state, player.id)])),
    ...(state.propertyEconomy === undefined ? {} : { propertyEconomy: clone(state.propertyEconomy) }),
    ...(state.propertyCities === undefined ? {} : { propertyCities: clone(state.propertyCities) }),
    ...(state.matchId === undefined ? {} : { matchId: state.matchId }),
    players: state.players.map(({ hand, ...player }) => ({ ...player, handCount: hand.length })),
    ...(quiz ? { jailQuiz: quiz } : {}),
    ...(quizResult ? { jailQuizResult: clone(quizResult) } : {}),
    turnIndex: state.turnIndex, turn: state.turn, round: state.round, stateCash: state.stateCash,
    properties: clone(state.properties), stopActive: state.stopActive, direction: state.direction,
    reverseTurns: state.reverseTurns, buildBanTurns: state.buildBanTurns, dice: [...state.dice],
    decision: visibleDecision, log: feedback.log, events: feedback.events, lastCard: feedback.lastCard, debt: clone(state.debt),
    winnerId: state.winnerId, eliminated: [...state.eliminated], ownHand: viewer ? [...viewer.hand] : [],
  };
}

export function getGameView(state: GameState, viewerId: string, options: GameViewOptions = {}): GameView {
  const viewer = state.players.find((player) => player.id === viewerId);
  if (!viewer) throw new Error('Pemain tidak ditemukan dalam permainan.');
  return projectGameView(state, viewer, options);
}

/** Public, read-only match projection which never assumes a participant identity. */
export function getSpectatorGameView(state: GameState): GameView {
  return projectGameView(state, undefined, {});
}

