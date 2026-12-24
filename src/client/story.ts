import type { LastMove } from '../engine/game';
import { ace } from '../engine/cards';
import type { MatchView, PlayerView, View } from '../shared/projection';
import { chips, list, text } from './text';

/** Turns the public state into the short lines that the TV and phones show. */
export const nameIn = (view: View) => (id: string) => view.seats.find(seat => seat.id === id)?.name ?? '';

export function statusFor(last: LastMove): string {
  if (last.allIn) return text('st_allIn');
  if (last.type === 'fold') return text(last.timedOut ? 'st_timeFold' : 'st_fold');
  if (last.type === 'check') return text(last.timedOut ? 'st_timeCheck' : 'st_check');
  return text(last.type === 'call' ? 'st_call' : 'st_raise', { count: last.amount });
}

export function statusOf(match: MatchView, player: PlayerView): string {
  const { result, phase } = match;
  if (result && player.dealt) {
    const penalty = result.penalties.find(item => item.id === player.id);
    const won = result.won.find(item => item.id === player.id);
    if (penalty) return text('st_penalty', { count: penalty.amount });
    if (player.folded) return text('st_fold');
    if (won) return result.pots[0]!.winners.includes(player.id) ? text('st_winner') : text('st_side', { count: won.amount });
    return text('st_lost');
  }
  if (!player.dealt) return text('st_out');
  if (match.actor === player.id) return text('st_thinking');
  if (player.allIn) return text('st_allIn');
  if (phase === 'deal' && player.cameBack) return text('st_back', { count: player.chips });
  const { last } = player;
  return last ? statusFor(last) : text('st_in');
}

export function revealStory(view: View, match: MatchView): { headline: string; lines: string[] } {
  const name = nameIn(view);
  const { result } = match;
  if (!result) return { headline: '', lines: [] };
  const main = result.pots[0]!;
  const headline = main.winners.length > 1 ? text('split', { names: list(main.winners.map(name)), count: main.amount }) :
    text('wins', { name: name(main.winners[0]!), count: result.won.find(item => item.id === main.winners[0])!.amount });
  const lines = result.penalties.map(item => text(match.shared.length ? 'penaltyAce' : 'penalty', { name: name(item.id), count: item.amount }));
  if (result.uncontested) lines.push(text('everyoneFolded'));
  else if (match.shared.length && main.winners.length === 1) {
    const { kind, score } = result.hands.find(item => item.id === main.winners[0])!.hand;
    const royal = kind === 'straightFlush' && score[1] === ace;
    lines.push(text(royal ? 'hand_royal' : 'hand_' + kind as 'hand_high', { name: name(main.winners[0]!) }));
  }
  for (const pot of result.pots.slice(1)) {
    if (pot.returned || pot.winners.every(id => main.winners.includes(id))) continue;
    lines.push(pot.winners.length > 1 ? text('split', { names: list(pot.winners.map(name)), count: pot.amount }) :
      text('alsoWins', { name: name(pot.winners[0]!), count: pot.amount }));
  }
  for (const id of result.busted) {
    const out = match.players.find(player => player.id === id)!.out;
    lines.push(text(out ? 'bustOut' : 'bust', { name: name(id) }));
  }
  return { headline, lines };
}

export function finalStory(view: View, match: MatchView) {
  const name = nameIn(view);
  const winners = match.ranking!.filter(row => row.place === 1);
  return {
    title: winners.length > 1 ? text('sharedWin', { names: list(winners.map(row => name(row.id))) }) : text('winsGame', { name: name(winners[0]!.id) }),
    after: match.round === 1 ? text('finalAfterOne') : text('finalAfter', { count: match.round }),
    chips: chips(winners[0]!.chips),
  };
}

export function roundLabel(view: View, match: MatchView) {
  return view.settings.end === 'rounds' ? text('roundOf', { round: match.round, total: view.settings.rounds }) : text('roundOnly', { round: match.round });
}
