const TILE_COUNT = 40;

export const BOARD_GEOMETRY = Object.freeze({
  trackCount: 11,
  interiorTrackCount: 9,
  // Larger perimeter track weight enlarges all 40 tiles without changing the outer board scale.
  edgeTrack: 2.05,
  innerTrack: 1,
});

const totalTrackWeight = BOARD_GEOMETRY.edgeTrack * 2
  + BOARD_GEOMETRY.innerTrack * BOARD_GEOMETRY.interiorTrackCount;

function trackCenter(track: number): number {
  const before = track === 1
    ? 0
    : BOARD_GEOMETRY.edgeTrack + (track - 2) * BOARD_GEOMETRY.innerTrack;
  const weight = track === 1 || track === BOARD_GEOMETRY.trackCount
    ? BOARD_GEOMETRY.edgeTrack
    : BOARD_GEOMETRY.innerTrack;
  return (before + weight / 2) * 100 / totalTrackWeight;
}

export function boardGridPosition(index: number) {
  if (index <= 10) return { row: 11, col: 11 - index };
  if (index <= 20) return { row: 21 - index, col: 1 };
  if (index <= 30) return { row: 1, col: index - 19 };
  return { row: index - 29, col: 11 };
}

/** Weighted percent coordinates keep the visual route aligned with the CSS grid. */
export function boardPoint(index: number) {
  const { row, col } = boardGridPosition(index);
  return { x: trackCenter(col), y: trackCenter(row) };
}

/** Keep a shared tile's pawns in one row below its readable name and price. */
export function boardPawnOffset(slot: number, count: number, position?: number) {
  const innerTrackPercent = BOARD_GEOMETRY.innerTrack * 100 / totalTrackWeight;
  const edgeTrackPercent = BOARD_GEOMETRY.edgeTrack * 100 / totalTrackWeight;
  const sharedSpan = innerTrackPercent * 0.45;
  const spacing = count > 1 ? Math.min(1.8, sharedSpan / (count - 1)) : 0;
  const row = position === undefined ? 1 : boardGridPosition(position).row;
  const verticalEdge = row > 1 && row < BOARD_GEOMETRY.trackCount;
  return { x: (slot - (count - 1) / 2) * spacing, y: verticalEdge ? innerTrackPercent * 0.16 : edgeTrackPercent * 0.145 };
}

export function perimeterPath(from: number, to: number, direction: 1 | -1): number[] {
  if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < TILE_COUNT)) return [];
  if (from === to) return [];
  const steps = direction === 1
    ? (to - from + TILE_COUNT) % TILE_COUNT
    : (from - to + TILE_COUNT) % TILE_COUNT;
  return Array.from({ length: steps + 1 }, (_, n) => (from + direction * n + TILE_COUNT) % TILE_COUNT);
}

/** Dice movement follows the perimeter; card transports are short visual jumps unless walking to Pertamina. */
export function pawnPath(from: number, to: number, direction: 1 | -1, steps?: number, walkPerimeter = false): number[] {
  if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < TILE_COUNT)) return [];
  if (from === to) return [];
  if (steps && Number.isInteger(steps) && steps > 0 && steps <= TILE_COUNT) {
    const landed = (from + direction * steps + TILE_COUNT) % TILE_COUNT;
    if (landed === to) {
      return Array.from({ length: steps + 1 }, (_, n) => (from + direction * n + TILE_COUNT) % TILE_COUNT);
    }
    if (walkPerimeter && landed !== to) {
      const firstLeg = Array.from({ length: steps + 1 }, (_, n) => (from + direction * n + TILE_COUNT) % TILE_COUNT);
      const secondLeg = perimeterPath(landed, to, direction).slice(1);
      return [...firstLeg, ...secondLeg];
    }
  }
  if (walkPerimeter) {
    return perimeterPath(from, to, direction);
  }
  return [from, to];
}
