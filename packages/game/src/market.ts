import { TILES, TILE_BY_ID } from '../../content/src/index.ts';
import { INDONESIAN_CITIES } from '../../content/src/cities.ts';
import type { PropertyCities, PropertyEconomy, Tile } from './types.ts';

type MatchEconomy = { propertyEconomy?: PropertyEconomy; propertyCities?: PropertyCities } | null | undefined;

/** Called once, after deck shuffles, with the same authoritative RNG as the match. */
export function createPropertyMarket(rng: () => number): { propertyCities: PropertyCities; propertyEconomy: PropertyEconomy } {
  const pool = [...INDONESIAN_CITIES];
  const propertyCities: PropertyCities = {};
  const propertyEconomy: PropertyEconomy = {};
  TILES.filter(tile => tile.kind === 'property').forEach((tile, index) => {
    // Partial Fisher–Yates: one authoritative draw per slot, no duplicate cities.
    const pick = index + Math.floor(Math.max(0, Math.min(.999999999, rng())) * (pool.length - index));
    [pool[index], pool[pick]] = [pool[pick], pool[index]];
    const city = propertyCities[tile.id] = { ...pool[index] };
    const price = Math.round(city.wage * .75 / 50_000) * 50_000;
    const scale = (fraction: number) => Math.max(10_000, Math.round(price * fraction / 10_000) * 10_000);
    propertyEconomy[tile.id] = { price, rents: [scale(.25), scale(.5), scale(.8)], buildCost: scale(.25), upgradeCost: scale(.35) };
  });
  return { propertyCities, propertyEconomy };
}

export function createPropertyEconomy(rng: () => number): PropertyEconomy {
  return createPropertyMarket(rng).propertyEconomy;
}

function matchTile(tile: Tile, match: MatchEconomy): Tile {
  const result = { ...tile };
  if (tile.rents) result.rents = [...tile.rents];
  const city = tile.kind === 'property' ? match?.propertyCities?.[tile.id] : undefined;
  if (city) {
    result.city = { ...city };
    result.name = city.name;
    result.group = city.group;
    result.color = city.color;
    result.source = 'original';
    result.description = `${city.name}, ${city.provinceName}. Harga permainan mengikuti ${city.wageType} ${city.year}.${tile.id === 'bandung' ? ' Pemilik sertifikat ini bebas Pungli.' : ''}`;
  }
  if (tile.kind === 'pungli' && match?.propertyCities?.bandung) result.description = `Bayar Rp1.000.000, kecuali pemilik ${match.propertyCities.bandung.name} (petak 27).`;
  const economy = tile.kind === 'property' ? match?.propertyEconomy?.[tile.id] : undefined;
  if (economy) {
    result.price = economy.price;
    result.rents = [...economy.rents];
    result.buildCost = economy.buildCost;
    result.upgradeCost = economy.upgradeCost;
  }
  return result;
}

/** Isolated display/rule tiles; absent snapshots keep old matches on reference prices. */
export function getMatchTiles(match?: MatchEconomy): Tile[] {
  return TILES.map(tile => matchTile(tile, match));
}

export function getMatchTile(match: MatchEconomy, tileId: string): Tile | undefined {
  const tile = TILE_BY_ID[tileId];
  return tile ? matchTile(tile, match) : undefined;
}
