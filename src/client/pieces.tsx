import { useEffect, useState } from 'react';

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

export function Card({ card, look = 'face', label }: { card: number | null; look?: 'face' | 'own' | 'back' | 'winner' | 'folded'; label: string }) {
  return <div className={'card ' + look} role="img" aria-label={label} key={String(card)}><span>{card ?? '?'}</span></div>;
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
