import { useEffect, useState, type CSSProperties } from 'react';
import { isFrench, suitOf } from '../engine/cards';
import { rankName } from './text';

/** Clubs, diamonds, hearts and spades, drawn so that no screen shows them as emoji. */
export const suits = [
  'M12 1a5 5 0 0 1 4.4 7.4 5 5 0 1 1-2.8 7.9L15.5 23h-7l1.9-6.7a5 5 0 1 1-2.8-7.9A5 5 0 0 1 12 1z',
  'M12 1l8 11-8 11-8-11z',
  'M12 22C5 16 2 12 2 8a5 5 0 0 1 10-1.6A5 5 0 0 1 22 8c0 4-3 8-10 14z',
  'M12 1c7 6 10 9 10 12.5a4.8 4.8 0 0 1-8.4 3.2L15.5 23h-7l1.9-6.3A4.8 4.8 0 0 1 2 13.5C2 10 5 7 12 1z',
];

/** A player's chips as columns of ten. One drawn chip stands for `unit` chips, the same for everyone at the table. */
export function Stack({ count, unit, pot = false }: { count: number; unit: number; pot?: boolean }) {
  const drawn = Math.ceil(count / unit);
  const columns = Array.from({ length: Math.ceil(drawn / 10) }, (_, index) => Math.min(10, drawn - index * 10));
  return <svg className={pot ? 'stack pot-stack' : 'stack'} aria-hidden="true" preserveAspectRatio="xMidYMax meet" viewBox={'0 0 ' + Math.max(1, columns.length) * 32 + ' 66'}
    style={{ aspectRatio: Math.max(1, columns.length) * 32 + ' / 66' }} data-chips={drawn}>
    {columns.map((height, column) => Array.from({ length: height }, (_, row) =>
      <g key={column + '-' + row} transform={'translate(' + column * 32 + ' ' + (57 - row * 6) + ')'}>
        <rect x="1" width="28" height="8" rx="3" /><path d="M8 1v6M22 1v6" />
      </g>))}
  </svg>;
}

export function Card({ card, look = 'face', label, lift }: { card: number | null; look?: 'face' | 'own' | 'back' | 'winner' | 'folded'; label: string;
  /** When this card jumps up as part of the winning hand, in groups from 0. */ lift?: number }) {
  const made = lift === undefined ? '' : ' made';
  const style = lift === undefined ? undefined : { '--lift': lift } as CSSProperties;
  if (card !== null && isFrench(card)) {
    const suit = suitOf(card);
    return <div className={'card french ' + look + (suit === 1 || suit === 2 ? ' red' : '') + made} style={style} role="img" aria-label={label} key={card}>
      <span>{rankName(card)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d={suits[suit]} /></svg></div>;
  }
  return <div className={'card ' + look + made} style={style} role="img" aria-label={label} key={String(card)}><span>{card ?? '?'}</span></div>;
}

export function useSecondsLeft(deadline: number | null, offset: number) {
  const left = () => deadline === null ? 0 : Math.max(0, Math.ceil((deadline - Date.now() - offset) / 1000));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    setSeconds(left());
    const timer = setInterval(() => setSeconds(left()), 250);
    return () => clearInterval(timer);
  }, [deadline, offset]);
  return seconds;
}
