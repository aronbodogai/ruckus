import { isFrench, rankOf, suitOf } from '../engine/cards';
import { catalog } from '../shared/i18n';

export type TextKey = keyof typeof catalog.ui;
type Params = Record<string, number | string>;
const numbers = new Intl.NumberFormat('en');
const lists = new Intl.ListFormat('en', { type: 'conjunction' });

export const number = (value: number) => numbers.format(value);
export const list = (values: string[]) => lists.format(values);
export function fill(template: string, params: Params = {}) {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return typeof value === 'number' ? number(value) : value ?? match;
  });
}
export const text = (key: TextKey, params?: Params) => fill(catalog.ui[key], params);
export const chips = (count: number) => count === 1 ? text('chipOne') : text('chips', { count });
/** What is printed on a card: a number, or J, Q, K and A. */
export const rankName = (card: number) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[rankOf(card)] ?? String(rankOf(card));
const courts = { 11: 'jack', 12: 'queen', 13: 'king', 14: 'ace' } as const;
/** A rank in words: "9" or "Ace". */
export const rankWord = (rank: number) => rank in courts ? text(`rank_${courts[rank as 11]}`) : String(rank);
/** Several cards of one rank: "9s" or "aces". */
export const ranksWord = (rank: number) => rank in courts ? text(`ranks_${courts[rank as 11]}`) : text('ranks', { rank });
/** A card in words, for screen readers. */
export function cardLabel(card: number | null): string {
  if (card === null) return text('hiddenCard');
  if (!isFrench(card)) return text('cardOf', { card });
  const rank = rankOf(card);
  return text('cardSuit', { rank: rankWord(rank), suit: text((['suit_clubs', 'suit_diamonds', 'suit_hearts', 'suit_spades'] as const)[suitOf(card)]!) });
}
export { catalog };
