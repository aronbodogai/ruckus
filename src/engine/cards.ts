/** Deck, seeded randomness and hand ranking. No I/O, clock or global randomness. */
export const deck: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(card => [card, card]);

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

export function shuffledDeck(seed: string, round: number): number[] {
  const random = generator(seed, 'deck:' + round);
  const cards = [...deck];
  for (let last = cards.length - 1; last > 0; last--) {
    const pick = random(last + 1);
    [cards[last], cards[pick]] = [cards[pick]!, cards[last]!];
  }
  return cards;
}

export type HandKind = 'run' | 'pair' | 'high';
export type Hand = { kind: HandKind; score: number[] };
const kindOrder: Record<HandKind, number> = { run: 2, pair: 1, high: 0 };

/** Ranks one card alone, or one card with the two shared cards. */
export function handOf(card: number, shared: readonly number[]): Hand {
  const cards = [card, ...shared].sort((left, right) => right - left);
  const [top, middle, low] = cards;
  if (middle !== undefined && low !== undefined) {
    if (top! - middle === 1 && middle - low === 1) return { kind: 'run', score: [kindOrder.run, top!] };
    if (top === middle) return { kind: 'pair', score: [kindOrder.pair, middle, low] };
    if (middle === low) return { kind: 'pair', score: [kindOrder.pair, middle, top!] };
  }
  return { kind: 'high', score: [kindOrder.high, ...cards] };
}

export function compareHands(left: Hand, right: Hand): number {
  for (let index = 0; index < Math.max(left.score.length, right.score.length); index++) {
    const difference = (left.score[index] ?? 0) - (right.score[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
