import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LastMove } from '../engine/game';
import type { MatchView, View } from '../shared/projection';
import { statusFor } from './story';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const holdMs = 1500;

/** The move that led from one state to the next, with the chips it cost. */
export function moveBetween(before: MatchView, after: MatchView): { id: string; last: LastMove; cost: number } | null {
  if (before.phase !== 'betting' || !before.actor || before.round !== after.round || before.turn === after.turn && before.phase === after.phase) return null;
  const player = after.players.find(item => item.id === before.actor)!;
  const old = before.players.find(item => item.id === before.actor)!;
  return player.last && { id: player.id, last: player.last, cost: player.bet - old.bet };
}

/** The table after the last move of a round and before its reveal, so that the move can still be seen. */
function lastMoment(before: View, after: View): View {
  const match = before.match!;
  const move = moveBetween(match, after.match!);
  const cost = move?.cost ?? 0;
  return { ...after, options: null, ahead: null, match: { ...match, actor: null, deadline: null, turn: match.turn + 1, pot: match.pot + cost,
    players: match.players.map(player => player.id !== move?.id ? player :
      { ...player, last: move.last, folded: move.last.type === 'fold', chips: player.chips - cost, bet: player.bet + cost }) } };
}

/** Holds back a reveal for a moment, on every screen alike. */
export function useMoment(view: View | undefined): View | undefined {
  const [shown, setShown] = useState({ view, held: null as View | null });
  let { held } = shown;
  if (shown.view !== view) {
    // Decided while rendering, so that the table is never taken down before the last move has been drawn on it.
    const before = shown.view;
    held = !still() && before?.match && view?.match && before.match.phase === 'betting' && view.match.phase === 'reveal' && before.match.round === view.match.round ?
      lastMoment(before, view) : null;
    setShown({ view, held });
  }
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setShown(current => ({ ...current, held: null })), holdMs);
    return () => clearTimeout(timer);
  }, [held]);
  return held ?? view;
}

const centre = (element: Element) => {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, box };
};

/** Draws each move over the table: a label rises from the card, a folded card leaves, and chips fly to the pot. */
export function Moves({ match }: { match: MatchView }) {
  const layer = useRef<HTMLDivElement>(null);
  const last = useRef(match);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = match;
    const move = moveBetween(before, match);
    const seat = move && document.querySelector('[data-seat="' + move.id + '"]');
    const card = seat?.querySelector('.card');
    const pot = document.querySelector('[data-pot]');
    if (!move || !card || !pot) return;
    const from = centre(card);
    const to = centre(pot);
    const fly = (element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      layer.current!.appendChild(element);
      const animation = element.animate(frames, { fill: 'both', ...options });
      animation.onfinish = () => element.remove();
    };
    const calm = still();
    const shift = (x: number, y: number, rest = '') => 'translate(-50%, -50%) translate(' + x + 'px, ' + y + 'px)' + rest;
    if (!calm && move.last.type === 'fold') {
      const copy = card.cloneNode(true) as HTMLElement;
      copy.className = 'card back leaving';
      copy.removeAttribute('role');
      copy.style.setProperty('--card', from.box.width + 'px');
      copy.style.height = from.box.height + 'px';
      copy.firstElementChild!.textContent = '';
      fly(copy, [{ transform: shift(from.x, from.y), opacity: 1 },
        { transform: shift((from.x + to.x) / 2, (from.y + to.y) / 2, ' rotate(-14deg) scale(.8)'), opacity: 1, offset: 0.6 },
        { transform: shift(to.x, to.y, ' rotate(-24deg) scale(.5)'), opacity: 0 }], { duration: 1000, easing: 'ease-in' });
    }
    if (!calm && move.cost > 0) {
      const start = centre(seat!.querySelector('.stack') ?? card);
      const count = Math.min(10, Math.ceil(move.cost / match.chipUnit));
      for (let chip = 0; chip < count; chip++) {
        const element = document.createElement('i');
        element.className = 'chip';
        fly(element, [{ transform: shift(start.x, start.y), opacity: 1 },
          { transform: shift((start.x + to.x) / 2 + (chip % 3 - 1) * 14, Math.min(start.y, to.y) - 24), opacity: 1, offset: 0.55 },
          { transform: shift(to.x, to.y), opacity: 1, offset: 0.95 }, { transform: shift(to.x, to.y), opacity: 0 }],
        { duration: 750, delay: chip * 60, easing: 'ease-in-out' });
      }
    }
    const label = document.createElement('b');
    label.className = 'move-label ' + move.last.type;
    label.textContent = statusFor(move.last);
    const rise = calm ? 0 : from.box.height * 0.55;
    const top = from.y - from.box.height * 0.2;
    // Kept inside the screen for seats at the edge.
    const x = Math.min(innerWidth - 80, Math.max(80, from.x));
    fly(label, [{ transform: shift(x, top, calm ? '' : ' scale(.6)'), opacity: 0 }, { transform: shift(x, top - rise * 0.5), opacity: 1, offset: 0.15 },
      { transform: shift(x, top - rise * 0.8), opacity: 1, offset: 0.75 }, { transform: shift(x, top - rise), opacity: 0 }], { duration: 1500, easing: 'ease-out' });
  }, [match]);
  return <div className="moves" ref={layer} aria-hidden="true" />;
}
