import { useState, type CSSProperties } from 'react';
import { ace, compareHands, handKinds, handOf, isFrench, madeOf, suitOf, type Hand } from '../engine/cards';
import type { MatchView, PlayerView } from '../shared/projection';
import { suits } from './pieces';
import { rankName, text } from './text';

const isRoyal = ({ kind, score }: Hand) => kind === 'straightFlush' && score[1] === ace;

/** A hand in a few words: "Pair of 9s". */
export function handName(hand: Hand): string {
  const rank = rankName(hand.score[1]! * 10);
  return text(isRoyal(hand) ? 'has_royal' : 'has_' + hand.kind as 'has_pair', { rank });
}

/** What everyone holds at a Community cards reveal, also those who folded, and when each hand is shown: the best comes last. */
export function handsAtReveal(match: MatchView): Map<string, { hand: Hand; order: number }> {
  const shared = match.shared.filter(card => card !== null);
  if (match.phase !== 'reveal' || !shared.length) return new Map();
  const held = match.players.filter(player => player.card !== null).map(player => ({ player, hand: handOf(player.card!, shared) }));
  held.sort((left, right) => Number(right.player.folded) - Number(left.player.folded) || compareHands(left.hand, right.hand));
  return new Map(held.map(({ player, hand }, order) => [player.id, { hand, order }]));
}

export function HandTag({ held, player }: { held: { hand: Hand; order: number } | undefined; player: PlayerView }) {
  if (!held) return null;
  return <em className={'hand-tag' + (player.folded ? ' gone' : '')} style={{ '--order': held.order } as CSSProperties}>{handName(held.hand)}</em>;
}

/** For each card of the winning hand, the group with which it jumps up. */
export function winningCards(match: MatchView): Map<number, number> {
  const winner = match.players.find(player => player.id === match.result?.pots[0]?.winners[0]);
  const shared = match.shared.filter(card => card !== null);
  if (match.phase !== 'reveal' || winner?.card == null || !shared.length) return new Map();
  return new Map(madeOf(winner.card, shared).flatMap((group, at) => group.map(card => [card, at] as const)));
}

/** How much rains down for each kind of hand, from three of a kind up. A royal flush gets the most. */
const amounts = [0, 0, 0, 10, 16, 24, 32, 44, 56];

/** Suits rain over the whole screen for a strong winning hand. A flush rains its own suit. */
export function Celebration({ match }: { match: MatchView }) {
  const [spread] = useState(() => Array.from({ length: 80 }, () => [Math.random(), Math.random(), Math.random()] as const));
  const winner = match.players.find(player => player.id === match.result?.pots[0]?.winners[0]);
  const shared = match.shared.filter(card => card !== null);
  if (winner?.card == null || !isFrench(winner.card) || !shared.length || match.result!.uncontested) return null;
  const hand = handOf(winner.card, shared);
  const count = isRoyal(hand) ? 80 : amounts[handKinds.indexOf(hand.kind)]!;
  const own = hand.kind === 'flush' || hand.kind === 'straightFlush' ? suitOf(madeOf(winner.card, shared)[0]![0]!) : null;
  return <div className={'rain' + (isRoyal(hand) ? ' royal' : '')} aria-hidden="true">{spread.slice(0, count).map(([left, delay, turn], index) =>
    <svg key={index} viewBox="0 0 24 24" style={{ left: left * 100 + '%', '--wait': delay, '--turn': turn } as CSSProperties}
      className={[1, 2].includes(own ?? index % 4) ? 'red' : ''}><path d={suits[own ?? index % 4]} /></svg>)}</div>;
}
