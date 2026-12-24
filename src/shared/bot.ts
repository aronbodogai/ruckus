import { compareHands, costsToFold, deck, frenchDeck, generator, handOf } from '../engine/cards';
import type { Move } from '../engine/game';
import { foldPenalty, type Settings } from '../engine/settings';
import type { MatchView, View } from './projection';

/** Eight names, so a table can always be filled. They say "Bot", so nobody takes one for a person. */
export const botNames = ['Pip', 'Moxie', 'Duke', 'Ziggy', 'Nova', 'Bolt', 'Fern', 'Otto'].map(name => 'Bot ' + name);

/** The cards a seat cannot see: its own is one of them. */
function unseen(match: MatchView, mode: Settings['mode']): number[] {
  const cards = [...mode === 'community' ? frenchDeck : deck];
  for (const card of [...match.players.map(player => player.card), ...match.shared]) {
    if (card !== null) cards.splice(cards.indexOf(card), 1);
  }
  return cards;
}

const samples = 300;
/**
 * The share of the pot a seat can expect if every card it cannot see is equally likely. Exact when only its own card is
 * missing. While shared cards are still closed, it tries out a number of random deals instead.
 */
export function winChance(view: View, random: (range: number) => number): number {
  const match = view.match!;
  const hidden = unseen(match, view.settings.mode);
  const rivals = match.players.filter(player => player.id !== view.seatId && player.card !== null && !player.folded).map(player => player.card!);
  const open = match.shared.filter(card => card !== null);
  const closed = match.shared.length - open.length;
  function share(own: number, shared: readonly number[]) {
    const hand = handOf(own, shared);
    let ties = 0;
    for (const card of rivals) {
      const result = compareHands(hand, handOf(card, shared));
      if (result < 0) return 0;
      if (result === 0) ties++;
    }
    return 1 / (1 + ties);
  }
  if (!closed) return hidden.reduce((sum, own) => sum + share(own, open), 0) / hidden.length;
  let total = 0;
  for (let sample = 0; sample < samples; sample++) {
    // Draws the seat's own card and the closed cards to the front.
    for (let place = 0; place <= closed; place++) {
      const pick = place + random(hidden.length - place);
      [hidden[place], hidden[pick]] = [hidden[pick]!, hidden[place]!];
    }
    total += share(hidden[0]!, [...open, ...hidden.slice(1, closed + 1)]);
  }
  return total / samples;
}

/** Chooses a move from the same view that a person in that seat gets, so a bot cannot know its own card. */
export function botMove(view: View, seed: string): Move {
  const match = view.match!;
  const options = view.options!;
  const me = match.players.find(player => player.id === view.seatId)!;
  const roll = generator(seed, 'bot:' + match.turn);
  const seats = match.players.filter(player => player.dealt && !player.folded).length;
  const chance = winChance(view, roll);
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
  const hidden = unseen(match, view.settings.mode);
  const penalty = hidden.filter(costsToFold).length / hidden.length * Math.min(foldPenalty, me.chips);
  // Somebody who bets has seen this bot's card, so a call is worth a little less than the cards alone say.
  const worth = chance * 0.9 * (match.pot + options.toCall) - options.toCall;
  return worth + penalty + roll(3) + 0.25 * heat * match.pot >= 0 ? { type: 'call' } : { type: 'fold' };
}

/** How long a bot seems to think, in milliseconds. Always well within the turn. */
export function botDelay(seed: string, turn: number, turnSeconds: number): number {
  return Math.min(1200 + generator(seed, 'think:' + turn)(1800), turnSeconds * 500);
}
