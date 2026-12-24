import { compareHands, deck, generator, handOf } from '../engine/cards';
import type { Move } from '../engine/game';
import type { MatchView, View } from './projection';

/** Eight names, so a table can always be filled. They say "Bot", so nobody takes one for a person. */
export const botNames = ['Pip', 'Moxie', 'Duke', 'Ziggy', 'Nova', 'Bolt', 'Fern', 'Otto'].map(name => 'Bot ' + name);

/** The cards a seat cannot see: its own is one of them. */
function unseen(match: MatchView): number[] {
  const cards = [...deck];
  for (const card of [...match.players.map(player => player.card), ...match.shared]) {
    if (card !== null) cards.splice(cards.indexOf(card), 1);
  }
  return cards;
}

/** The share of the pot a seat can expect if every card it cannot see is equally likely. */
export function winChance(match: MatchView, seatId: string): number {
  const hidden = unseen(match);
  const rivals = match.players.filter(player => player.id !== seatId && player.card !== null && !player.folded).map(player => player.card!);
  let total = 0;
  let share = 0;
  function count(own: number, shared: readonly number[]) {
    const hand = handOf(own, shared);
    const results = rivals.map(card => compareHands(hand, handOf(card, shared)));
    total++;
    if (results.every(result => result >= 0)) share += 1 / (1 + results.filter(result => result === 0).length);
  }
  hidden.forEach((own, index) => {
    if (!match.shared.includes(null)) return count(own, match.shared as number[]);
    const rest = hidden.toSpliced(index, 1);
    rest.forEach((first, place) => { for (const second of rest.slice(place + 1)) count(own, [first, second]); });
  });
  return share / total;
}

/** Chooses a move from the same view that a person in that seat gets, so a bot cannot know its own card. */
export function botMove(view: View, seed: string): Move {
  const match = view.match!;
  const options = view.options!;
  const me = match.players.find(player => player.id === view.seatId)!;
  const roll = generator(seed, 'bot:' + match.turn);
  const seats = match.players.filter(player => player.dealt && !player.folded).length;
  const chance = winChance(match, me.id);
  const mood = roll(100);
  // Elimination has no round limit. Bots get bolder every round, so that it ends while people still care.
  const heat = view.settings.end === 'elimination' ? Math.min(1, match.round / 12) : 0;
  const strong = chance * seats > 1.4 - 0.4 * heat && mood < 75 + 20 * heat;
  const bluff = mood >= 93;
  // One raise per betting round keeps bots from raising each other for ever. Late in Elimination they sometimes answer a raise with another.
  const again = me.last?.type !== 'raise' || heat === 1 && mood < 50;
  // A tiny raise into a big pot changes nothing and makes everyone act again.
  const matters = options.maxRaise > 0 && options.maxRaise * 8 >= match.pot;
  if (matters && again && (strong || bluff)) {
    const most = Math.max(2, Math.ceil(match.pot * (strong ? 0.75 : 0.5)));
    const usual = 1 + roll(Math.min(options.maxRaise, most));
    return { type: 'raise', by: Math.max(usual, Math.floor(options.maxRaise * heat)) };
  }
  if (options.canCheck) return { type: 'check' };
  const hidden = unseen(match);
  const penalty = hidden.filter(card => card === 10).length / hidden.length * Math.min(10, me.chips);
  // Somebody who bets has seen this bot's card, so a call is worth a little less than the cards alone say.
  const worth = chance * 0.9 * (match.pot + options.toCall) - options.toCall;
  return worth + penalty + roll(3) + 0.25 * heat * match.pot >= 0 ? { type: 'call' } : { type: 'fold' };
}

/** How long a bot seems to think, in milliseconds. Always well within the turn. */
export function botDelay(seed: string, turn: number, turnSeconds: number): number {
  return Math.min(1200 + generator(seed, 'think:' + turn)(1800), turnSeconds * 500);
}
