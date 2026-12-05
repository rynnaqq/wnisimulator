import type { RoomView } from '../../../packages/protocol/src/index';

export function acceptProjection(current: RoomView | null, next: RoomView, userId: string, retiredRevision?: number, source: 'realtime' | 'lookup' = 'realtime'): boolean {
  if (next.myPlayerId !== userId || !next.players.some(player => player.id === userId)) return false;
  if (source === 'realtime' && (retiredRevision !== undefined || (current && current.code !== next.code))) return false;
  if (!Number.isSafeInteger(next.revision) || next.revision! <= (retiredRevision ?? -1)) return false;
  return current?.code !== next.code || next.revision! >= (current.revision ?? 0);
}
