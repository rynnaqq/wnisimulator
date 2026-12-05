import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Avatar, CHARACTERS } from './ui';
import { boardPawnOffset, boardPoint } from './board-motion';

interface BoardPawnProps {
  id: string;
  name: string;
  character: number;
  position: number;
  slot: number;
  count: number;
  active: boolean;
  mine: boolean;
  path: number[];
  motionKey: string;
  reduceMotion: boolean;
}

export default function BoardPawn({ id, name, character, position, slot, count, active, mine, path, motionKey, reduceMotion }: BoardPawnProps) {
  const token = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const lastMotion = useRef(motionKey);
  const offset = boardPawnOffset(slot, count, position);
  const point = boardPoint(position);
  const transform = (index: number) => {
    const p = boardPoint(index);
    const stepOffset = boardPawnOffset(slot, count, index);
    return `translate(${p.x + stepOffset.x}%, ${p.y + stepOffset.y}%)`;
  };
  const color = (CHARACTERS[character] || CHARACTERS[0]).color;

  useLayoutEffect(() => {
    const el = token.current;
    const figure = body.current;
    if (!el || !figure) return;
    // Snapshot replay and preference changes never replay old game movement.
    if (lastMotion.current === motionKey || reduceMotion || path.length < 2 || document.visibilityState !== 'visible' || typeof el.animate !== 'function') {
      lastMotion.current = motionKey;
      return;
    }
    lastMotion.current = motionKey;
    el.dataset.moving = 'true';
    const walking = path.length > 2;
    const duration = walking ? Math.min(1650, Math.max(440, (path.length - 1) * 110)) : 480;
    const movement = el.animate(path.map((index, n) => ({ transform: transform(index), offset: n / (path.length - 1) })), { duration, easing: walking ? 'linear' : 'cubic-bezier(.22,.8,.3,1)' });
    const hop = figure.animate(walking ? [
      { translate: '0 0', scale: '1 1' }, { translate: '0 -5px', scale: '.94 1.06', offset: .45 }, { translate: '0 0', scale: '1.05 .95', offset: .88 }, { translate: '0 0', scale: '1 1' },
    ] : [{ opacity: .35, scale: '.6' }, { opacity: 1, scale: '1.15', offset: .8 }, { opacity: 1, scale: '1' }], { duration: walking ? duration / (path.length - 1) : duration, iterations: walking ? path.length - 1 : 1, easing: 'ease-out' });
    movement.onfinish = () => { delete el.dataset.moving; };
    return () => { movement.cancel(); hop.cancel(); delete el.dataset.moving; };
    // A room/game version is the animation event. Heartbeat objects do not restart it.
  }, [motionKey, reduceMotion]);

  return <span ref={token} className={`pawn-token ${active ? 'pawn-active' : ''} ${mine ? 'pawn-mine' : ''}`} data-player-id={id} data-position={position} data-edge={position % 10 !== 0 && (position > 30 || position > 10 && position < 20) ? 'vertical' : 'horizontal'} data-shared={count > 1 || undefined} aria-hidden="true" style={{ transform: `translate(${point.x + offset.x}%, ${point.y + offset.y}%)`, '--pawn-color': color } as CSSProperties}>
    <span className="pawn-anchor"><i className="pawn-shadow" /><span ref={body} className="pawn-body" title={name}><Avatar character={character} size="small" />{mine && <i className="pawn-mine-dot" />}</span>{active && <i className="pawn-turn-marker" />}</span>
  </span>;
}
