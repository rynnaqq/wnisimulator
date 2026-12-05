import { describe, expect, test } from 'vitest';
import { BOARD_GEOMETRY, boardGridPosition, boardPawnOffset, boardPoint, pawnPath } from '../../apps/web/src/board-motion';

describe('board pawn movement', () => {
  test('locates all four corners in the same clockwise board grid', () => {
    expect([0, 10, 20, 30].map(boardGridPosition)).toEqual([
      { row: 11, col: 11 }, { row: 11, col: 1 }, { row: 1, col: 1 }, { row: 1, col: 11 },
    ]);
    const totalWeight = BOARD_GEOMETRY.edgeTrack * 2 + BOARD_GEOMETRY.innerTrack * BOARD_GEOMETRY.interiorTrackCount;
    const edgeCenter = BOARD_GEOMETRY.edgeTrack * 50 / totalWeight;
    expect(boardPoint(10).x).toBeCloseTo(edgeCenter);
    expect(boardPoint(20).y).toBeCloseTo(edgeCenter);
  });

  test('centers all 40 enlarged perimeter tiles while preserving the outer square', () => {
    const totalWeight = BOARD_GEOMETRY.edgeTrack * 2 + BOARD_GEOMETRY.innerTrack * BOARD_GEOMETRY.interiorTrackCount;
    const expectedCenter = (track: number) => {
      const before = track === 1 ? 0 : BOARD_GEOMETRY.edgeTrack + (track - 2) * BOARD_GEOMETRY.innerTrack;
      const weight = track === 1 || track === BOARD_GEOMETRY.trackCount ? BOARD_GEOMETRY.edgeTrack : BOARD_GEOMETRY.innerTrack;
      return (before + weight / 2) * 100 / totalWeight;
    };

    for (let index = 0; index < 40; index++) {
      const grid = boardGridPosition(index);
      expect(boardPoint(index)).toEqual({ x: expectedCenter(grid.col), y: expectedCenter(grid.row) });
    }
    expect(expectedCenter(1) + (100 - expectedCenter(11))).toBeCloseTo(BOARD_GEOMETRY.edgeTrack * 100 / totalWeight);
    expect(expectedCenter(6)).toBe(50);

    expect(BOARD_GEOMETRY.edgeTrack).toBeGreaterThan(BOARD_GEOMETRY.innerTrack);
    const squareTileArea = (100 / 11) ** 2;
    const perimeterTileArea = BOARD_GEOMETRY.edgeTrack * BOARD_GEOMETRY.innerTrack * (100 / totalWeight) ** 2;
    expect(perimeterTileArea).toBeGreaterThan(squareTileArea);
    expect(totalWeight).toBeCloseTo(BOARD_GEOMETRY.edgeTrack * 2 + BOARD_GEOMETRY.innerTrack * 9);
  });

  test('visits every tile, turns corners, and wraps across Gajian', () => {
    expect(pawnPath(8, 13, 1, 5)).toEqual([8, 9, 10, 11, 12, 13]);
    expect(pawnPath(37, 3, 1, 6)).toEqual([37, 38, 39, 0, 1, 2, 3]);
    expect(pawnPath(2, 37, -1, 5)).toEqual([2, 1, 0, 39, 38, 37]);
  });

  test('treats forced moves as a jump unless walking along the perimeter to Pertamina', () => {
    expect(pawnPath(2, 20, 1, 6)).toEqual([2, 20]);
    expect(pawnPath(2, 7, 1)).toEqual([2, 7]);
    expect(pawnPath(7, 7, 1)).toEqual([]);
    expect(pawnPath(2, 34, 1, 5, true)).toEqual(Array.from({ length: 33 }, (_, n) => 2 + n));
    expect(pawnPath(28, 34, 1, undefined, true)).toEqual([28, 29, 30, 31, 32, 33, 34]);
  });

  test('does not animate an invalid or off-board position', () => {
    expect(pawnPath(-1, 4, 1, 5)).toEqual([]);
    expect(pawnPath(4, -1, 1, 5)).toEqual([]);
    expect(pawnPath(40, 0, 1, 1)).toEqual([]);
  });

  test('keeps every shared pawn below the label without spilling into adjacent tiles', () => {
    expect(boardPawnOffset(0, 1, 15).y).toBeLessThan(boardPawnOffset(0, 1, 1).y);
    const totalWeight = BOARD_GEOMETRY.edgeTrack * 2 + BOARD_GEOMETRY.innerTrack * BOARD_GEOMETRY.interiorTrackCount;
    const narrowTileWidth = 960 * BOARD_GEOMETRY.innerTrack / totalWeight;
    for (const count of [1, 2, 3, 4, 5]) {
      const offsets = Array.from({ length: count }, (_, slot) => boardPawnOffset(slot, count));
      expect(offsets.every(offset => offset.y > 1 && offset.y < 2.5)).toBe(true);
      expect(offsets.reduce((sum, offset) => sum + offset.x, 0)).toBeCloseTo(0);
      // At the 960px detail size, shared 30px pawns fit inside the narrower inner track.
      expect((offsets.at(-1)!.x - offsets[0].x) * 9.6 + (count > 1 ? 30 : 38)).toBeLessThan(narrowTileWidth);
      expect(new Set(offsets.map(offset => offset.x)).size).toBe(count);
    }
  });
});
