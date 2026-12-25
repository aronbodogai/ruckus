/**
 * Decks, seeded randomness and hand ranking. No I/O, clock or global randomness.
 * A Classic card is its number, 1 to 10. A French card is rank times 10 plus suit, so 20 to 143: ranks 2 to 14, where
 * 11 to 14 are jack, queen, king and ace, and suits 0 to 3 are clubs, diamonds, hearts and spades.
 */
export const deck: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(card => [card, card]);
export const frenchDeck: readonly number[] = Array.from({ length: 13 }, (_, index) => index + 2).flatMap(rank => [0, 1, 2, 3].map(suit => rank * 10 + suit));
export const ace = 14;
export const isFrench = (card: number) => card >= 20;
export const rankOf = (card: number) => isFrench(card) ? Math.floor(card / 10) : card;
export const suitOf = (card: number) => card % 10;
/** Folding the best card of the deck costs extra: a 10 in Classic, an ace in Community cards. */
export const costsToFold = (card: number) => rankOf(card) === (isFrench(card) ? ace : 10);

/** A generator for one purpose of one game (sfc32, keyed by an FNV-1a style hash of the seed and label). */
export function generator(seed: string, label: string) {
  const words = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x71374491].map((basis, lane) => {
    let hash = basis;
    for (const char of seed + '|' + label + '|' + lane) {
      hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
      hash ^= hash >>> 15;
    }
    return hash | 0;
  });
  let [a, b, c, d] = words as [number, number, number, number];
  const next = () => {
    const sum = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = c << 21 | c >>> 11;
    c = c + sum | 0;
    return sum >>> 0;
  };
  for (let warm = 0; warm < 12; warm++) next();
  /** A whole number from 0 up to, not including, the range. Every value is equally likely. */
  return (range: number) => {
    const limit = 0x100000000 - 0x100000000 % range;
    let value = next();
    while (value >= limit) value = next();
    return value % range;
  };
}

export function shuffledDeck(seed: string, round: number, from: readonly number[] = deck): number[] {
  const random = generator(seed, 'deck:' + round);
  const cards = [...from];
  for (let last = cards.length - 1; last > 0; last--) {
    const pick = random(last + 1);
    [cards[last], cards[pick]] = [cards[pick]!, cards[last]!];
  }
  return cards;
}

export const handKinds = ['high', 'pair', 'twoPair', 'three', 'straight', 'flush', 'fullHouse', 'four', 'straightFlush'] as const;
export type HandKind = typeof handKinds[number];
export type Hand = { kind: HandKind; score: number[] };

/** The top rank of the best five in a row, or 0. An ace also counts as 1. */
function straightTop(ranks: readonly number[]): number {
  const held = new Set(ranks);
  if (held.has(ace)) held.add(1);
  for (let top = ace; top >= 5; top--) if ([0, 1, 2, 3, 4].every(step => held.has(top - step))) return top;
  return 0;
}

/** Ranks one Classic card alone, or the best five of one French card and the shared cards. */
export function handOf(card: number, shared: readonly number[]): Hand {
  const cards = [card, ...shared].sort((left, right) => right - left);
  const ranks = cards.map(rankOf);
  const make = (kind: HandKind, ...score: number[]): Hand => ({ kind, score: [handKinds.indexOf(kind), ...score] });
  const suited = [0, 1, 2, 3].map(suit => cards.filter(item => isFrench(item) && suitOf(item) === suit).map(rankOf)).find(held => held.length >= 5);
  const straightFlush = suited ? straightTop(suited) : 0;
  if (straightFlush) return make('straightFlush', straightFlush);
  /** Ranks that appear at least so often, highest first. */
  const sets = (size: number) => [...new Set(ranks)].filter(rank => ranks.filter(other => other === rank).length >= size);
  const others = (count: number, ...used: number[]) => ranks.filter(rank => !used.includes(rank)).slice(0, count);
  const [four] = sets(4);
  if (four) return make('four', four, ...others(1, four));
  const [three] = sets(3);
  const pairs = sets(2).filter(rank => rank !== three);
  if (three && pairs[0]) return make('fullHouse', three, pairs[0]);
  if (suited) return make('flush', ...suited.slice(0, 5));
  const straight = straightTop(ranks);
  if (straight) return make('straight', straight);
  if (three) return make('three', three, ...others(2, three));
  if (pairs[0] && pairs[1]) return make('twoPair', pairs[0], pairs[1], ...others(1, pairs[0], pairs[1]));
  if (pairs[0]) return make('pair', pairs[0], ...others(3, pairs[0]));
  return make('high', ...ranks.slice(0, 5));
}

/** The cards that make a hand what it is, in the groups in which they are shown: a full house is three cards, then two. */
export function madeOf(card: number, shared: readonly number[]): number[][] {
  const cards = [card, ...shared];
  const { kind, score } = handOf(card, shared);
  const [, first = 0, second = 0] = score;
  const all = (rank: number) => cards.filter(item => rankOf(item) === rank);
  if (kind === 'high') return [all(first)];
  if (kind === 'pair' || kind === 'three' || kind === 'four') return [all(first)];
  if (kind === 'twoPair') return [all(first), all(second)];
  // With two threes, only two cards of the lower one count.
  if (kind === 'fullHouse') return [all(first), all(second).slice(0, 2)];
  const suit = [0, 1, 2, 3].find(item => cards.filter(other => suitOf(other) === item).length >= 5);
  if (kind === 'flush') return [cards.filter(item => suitOf(item) === suit).sort((left, right) => right - left).slice(0, 5)];
  return [4, 3, 2, 1, 0].map(step => first - step).map(rank => rank === 1 ? ace : rank)
    .map(rank => [all(rank).find(item => kind === 'straight' || suitOf(item) === suit)!]);
}

export function compareHands(left: Hand, right: Hand): number {
  for (let index = 0; index < Math.max(left.score.length, right.score.length); index++) {
    const difference = (left.score[index] ?? 0) - (right.score[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

/**
 * Which entry of a hand's score settles it among the hands of the same kind, or null when none has to. A losing hand
 * loses to the best one there. The best hand needs the furthest entry that sets it apart from another.
 */
export function decidedAt(hand: Hand, hands: readonly Hand[]): number | null {
  const same = hands.filter(other => other.kind === hand.kind);
  const best = same.reduce((left, right) => compareHands(right, left) > 0 ? right : left, hand);
  const splitFrom = (other: Hand) => hand.score.findIndex((value, index) => value !== other.score[index]);
  const at = compareHands(best, hand) > 0 ? splitFrom(best) : Math.max(-1, ...same.map(splitFrom));
  return at < 0 ? null : at;
}
