import type { Card, CardCopy, Effect, PropertyCities } from './types.ts';
import { TILE_BY_ID } from '../../content/src/index.ts';

export function editorialCopy(copy: CardCopy): CardCopy {
  return { title: copy.title, text: copy.text, tag: copy.tag, icon: copy.icon, sourceNote: copy.sourceNote };
}

export function withCardCopy(card: Card, copy?: CardCopy): Card {
  return copy ? { ...card, ...editorialCopy(copy) } : card;
}

/** Adapt only the fictional travel instructions; source titles and citations stay intact. */
export function withMatchCities(card: Card, cities?: PropertyCities): Card {
  if (!cities) return card;
  const destinations = new Map<string, string>();
  const collect = (effects: Effect[]) => {
    for (const effect of effects) {
      if (effect.type === 'move' && cities[effect.target] && TILE_BY_ID[effect.target]) destinations.set(TILE_BY_ID[effect.target].name, cities[effect.target].name);
      if (effect.type === 'roll') effect.outcomes.forEach(outcome => collect(outcome.effects));
      if (effect.type === 'choice') effect.options.forEach(option => collect(option.effects));
    }
  };
  collect(card.effects);
  if (!destinations.size) return card;
  const pattern = new RegExp(`\\b(${[...destinations.keys()].join('|')})\\b`, 'g');
  const text = (value: string) => {
    const boundary = card.newsSourceIds?.length ? value.indexOf('Efek permainan:') : -1;
    if (boundary < 0) return value.replace(pattern, name => destinations.get(name)!);
    return value.slice(0, boundary) + value.slice(boundary).replace(pattern, name => destinations.get(name)!);
  };
  const effects = (items: Effect[]): Effect[] => items.map(effect => effect.type === 'roll'
    ? { ...effect, outcomes: effect.outcomes.map(outcome => ({ ...outcome, text: text(outcome.text), effects: effects(outcome.effects) })) }
    : effect.type === 'choice' ? { ...effect, options: effect.options.map(option => ({ ...option, label: text(option.label), description: text(option.description), effects: effects(option.effects) })) } : effect);
  return { ...card, text: text(card.text), effects: effects(card.effects) };
}
