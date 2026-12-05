import { useEffect, useRef } from 'react';
import type { GameView } from '../../../packages/game/src/types';
import { configureGameAudio, playGameSound, type SoundCue } from './audio';

export interface UseGameAudioOptions {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  muted: boolean;
  volume: number;
  active: boolean;
}

export interface GameAudioSnapshot {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  active: boolean;
}

export interface GameAudioTracker {
  update(snapshot: GameAudioSnapshot): SoundCue[];
  reset(): void;
}

interface Cursor {
  scope: string;
  version: number;
  status: GameView['status'];
  eventKeys: Set<string>;
  logKeys: Set<string>;
  diceSignature: string;
  turnSignature: string;
}

const gameScope = (game: GameView, roomCode?: string) => {
  const match = game.matchId ?? `legacy:${game.players.map(player => player.id).join(',')}`;
  return `${roomCode ?? 'local'}:${match}`;
};

const diceSignature = (game: GameView) => game.decision.kind === 'dice' && game.dice.length
  ? `${game.turn}:${game.decision.playerId}:${game.dice.join('-')}`
  : '';

const eventKey = (scope: string, id: number) => `${scope}:event:${id}`;
const logKey = (scope: string, id: number) => `${scope}:log:${id}`;

function initialCursor(game: GameView, roomCode?: string): Cursor {
  const scope = gameScope(game, roomCode);
  return {
    scope,
    version: game.version,
    status: game.status,
    eventKeys: new Set((game.events ?? []).map(event => eventKey(scope, event.id))),
    logKeys: new Set(game.log.map(entry => logKey(scope, entry.id))),
    diceSignature: diceSignature(game),
    turnSignature: `${game.turn}:${game.decision.playerId}`,
  };
}

/** Converts only authoritative public deltas into cues and consumes inactive deltas silently. */
export function createGameAudioTracker(): GameAudioTracker {
  let cursor: Cursor | null = null;

  return {
    update({ game, roomCode, myPlayerId, active }) {
      if (!game) {
        cursor = null;
        return [];
      }

      const scope = gameScope(game, roomCode);
      const restarted = cursor && cursor.scope === scope
        && (game.version < cursor.version || (cursor.status === 'finished' && game.status === 'playing'));
      if (!cursor || cursor.scope !== scope || restarted) {
        cursor = initialCursor(game, roomCode);
        return [];
      }

      const cues: SoundCue[] = [];
      const addCue = (cue: SoundCue) => { if (!cues.includes(cue)) cues.push(cue); };

      for (const event of game.events ?? []) {
        const key = eventKey(scope, event.id);
        if (cursor.eventKeys.has(key)) continue;
        cursor.eventKeys.add(key);
        addCue(event.kind === 'card_drawn' ? 'card-draw' : 'dice-roll');
      }

      const currentDice = diceSignature(game);
      if (currentDice && currentDice !== cursor.diceSignature) addCue('dice-roll');

      for (const entry of game.log) {
        const key = logKey(scope, entry.id);
        if (cursor.logKeys.has(key)) continue;
        cursor.logKeys.add(key);
        if (entry.kind === 'money' && !entry.adminOnly) addCue('money');
      }

      const currentTurn = `${game.turn}:${game.decision.playerId}`;
      if (myPlayerId && currentTurn !== cursor.turnSignature && game.status === 'playing' && game.decision.playerId === myPlayerId) {
        addCue('your-turn');
      }

      if (cursor.status === 'playing' && game.status === 'finished' && game.winnerId) addCue('game-win');

      cursor.version = game.version;
      cursor.status = game.status;
      cursor.diceSignature = currentDice;
      cursor.turnSignature = currentTurn;

      // Journals are intentionally short, but cap long-lived local cursors too.
      if (cursor.eventKeys.size > 256) cursor.eventKeys = new Set((game.events ?? []).map(event => eventKey(scope, event.id)));
      if (cursor.logKeys.size > 512) cursor.logKeys = new Set(game.log.map(entry => logKey(scope, entry.id)));

      if (!active) return [];
      return cues.includes('game-win') ? ['game-win'] : cues;
    },
    reset() { cursor = null; },
  };
}

export function useGameAudio({ game, roomCode, myPlayerId, muted, volume, active }: UseGameAudioOptions): void {
  const tracker = useRef<GameAudioTracker | null>(null);
  if (!tracker.current) tracker.current = createGameAudioTracker();
  const audioActive = active && Boolean(game);

  useEffect(() => {
    configureGameAudio({ muted, volume, active: audioActive });
  }, [muted, volume, audioActive]);

  useEffect(() => {
    const cues = tracker.current!.update({ game, roomCode, myPlayerId, active: audioActive });
    for (const cue of cues) playGameSound(cue);
  }, [game, roomCode, myPlayerId, audioActive]);

  useEffect(() => () => {
    tracker.current?.reset();
    configureGameAudio({ muted: true, volume: 0, active: false });
  }, []);
}
