import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { CARDS, CARD_BY_ID, TILE_BY_ID, getMatchTiles } from '../../../packages/game/src/index';
import type { Card, CardCopies, GameView } from '../../../packages/game/src/types';
import { withCardCopy, withMatchCities } from '../../../packages/game/src/card-copy';

const Context = createContext({ cards: CARDS, byId: CARD_BY_ID, tileById: TILE_BY_ID });

export function CardCatalogProvider({ copies, game, children }: { copies: CardCopies; game?: GameView | null; children: ReactNode }) {
  const value = useMemo(() => {
    const cards = CARDS.map(card => withMatchCities(withCardCopy(card, copies[card.id]), game?.propertyCities));
    return { cards, byId: Object.fromEntries(cards.map(card => [card.id, card])) as Record<string, Card>, tileById: Object.fromEntries(getMatchTiles(game).map(tile => [tile.id, tile])) };
  }, [copies, game?.propertyCities, game?.propertyEconomy]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useCardCatalog = () => useContext(Context);
