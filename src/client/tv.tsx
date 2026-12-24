import { Fragment } from 'react';
import type { MatchView, View } from '../shared/projection';
import { Card, Stack, useSecondsLeft } from './pieces';
import { Celebration, HandTag, handsAtReveal, winningCards } from './hands';
import { Moves } from './motion';
import { finalStory, nameIn, revealStory, roundLabel, statusOf } from './story';
import { cardLabel, catalog, chips, number, text } from './text';
import { useInvite } from './invite';

const { ui } = catalog;

function Clock({ seconds, total }: { seconds: number; total: number }) {
  const size = 2 * Math.PI * 58;
  return <div className="clock" role="img" aria-label={text('secondsLeft', { count: seconds })}>
    <svg aria-hidden="true" viewBox="0 0 132 132"><circle cx="66" cy="66" r="58" />
      <circle className="left" cx="66" cy="66" r="58" strokeDasharray={size * Math.min(1, seconds / total) + ' ' + size} transform="rotate(-90 66 66)" /></svg>
    <span>{seconds}</span>
  </div>;
}

function Seats({ view, match }: { view: View; match: MatchView }) {
  const name = nameIn(view);
  const open = match.phase === 'reveal';
  const ready = view.ready;
  const hands = handsAtReveal(match);
  const lifts = winningCards(match);
  return <ul className={'tv-seats' + (match.players.length > 6 ? ' many' : '')} style={{ gridTemplateColumns: 'repeat(' + match.players.length + ', minmax(0, 1fr))' }}>
    {match.players.map(player => {
      const winner = match.result?.won.some(item => item.id === player.id);
      return <li key={player.id} data-seat={player.id} className={(player.folded || !player.dealt ? 'dim' : '') + (match.actor === player.id ? ' active' : '')}>
        {player.dealt ? <Card card={player.card} look={!open ? 'back' : player.folded ? 'folded' : winner ? 'winner' : 'face'}
          label={cardLabel(player.card)} lift={winner ? lifts.get(player.card!) : undefined} /> : <div className="card empty" />}
        <HandTag held={hands.get(player.id)} player={player} />
        <div className="stack-slot"><Stack count={player.chips} unit={match.chipUnit} /></div>
        <strong>{name(player.id)}</strong>
        <span>{chips(player.chips)}</span>
        <small>{statusOf(match, player)}{open && ready.includes(player.id) && ' · ' + ui.ready}</small>
      </li>;
    })}
  </ul>;
}

export function TvLobby({ view }: { view: View }) {
  const { qr, link } = useInvite(view.code, 520);
  return <main className="tv"><div className="tv-stage tv-lobby">
    <div>
      <p className="tv-brand">{ui.brand}</p>
      <h1>{ui.joinOn}</h1>
      <p className="tv-link">{link.replace(/^https?:\/\//, '').replace(/\/\?.*$/, '')}</p>
      <p className="tv-code">{view.code}</p>
      <ul className="tv-names" aria-label={ui.players}>{view.seats.map(seat => <li key={seat.id}>{seat.name}</li>)}</ul>
    </div>
    {qr && <img src={qr} alt={ui.inviteQr} />}
  </div></main>;
}

export function Tv({ view, offset }: { view: View; offset: number }) {
  const match = view.match!;
  const seconds = useSecondsLeft(match.deadline, offset);
  const name = nameIn(view);
  if (match.phase === 'finished') {
    const story = finalStory(view, match);
    return <main className="tv"><div className="tv-stage tv-final">
      <div><p>{story.after}</p><div><h1>{story.title}</h1><p className="tv-final-chips">{text('chipsAtEnd', { count: match.ranking![0]!.chips })}</p></div>
        <p className="soft">{ui.rematchTv}</p></div>
      <Ranking view={view} />
    </div></main>;
  }
  const top = <header><span>{ui.brand}</span>
    <span className="soft">{match.phase === 'reveal' ? ui[view.settings.mode] : match.shared.length ? ui[('street_' + match.shared.filter(card => card !== null).length) as 'street_0'] : ui.classic}</span>
    <span>{roundLabel(view, match)}</span></header>;
  if (match.phase === 'reveal') {
    const { headline, lines } = revealStory(view, match);
    const lifts = winningCards(match);
    return <main className={'tv reveal' + (match.shared.length ? ' with-hands' : '')}><div className="tv-stage">{top}
      <div className="tv-middle"><h1>{headline}</h1>
        <div className="tv-side">
          {match.shared.length > 0 && <div className="tv-shared small">{match.shared.map((card, index) => <Card key={index} card={card} label={cardLabel(card)} lift={lifts.get(card!)} />)}</div>}
          <div className="tv-story">{lines.map(line => <p key={line}>{line}</p>)}
            {view.awaited.length > 0 && <p className="tv-ready">{text('readyCount', { count: view.ready.length, total: view.awaited.length })} · {text('nextIn', { count: seconds })}</p>}</div></div></div>
      <Seats view={view} match={match} />
    </div><Celebration match={match} /></main>;
  }
  const actor = match.players.find(player => player.id === match.actor);
  const raiser = match.players.find(player => player.last?.type === 'raise' && player.bet === match.topBet);
  const owed = actor ? Math.min(match.topBet - actor.bet, actor.chips) : 0;
  return <main className="tv"><div className="tv-stage">{top}
    <div className={'tv-middle table-middle' + (match.shared.length ? ' poker' : '')}>
      <div className="tv-pot"><b>{number(match.pot)}</b><div><span data-pot><Stack count={match.pot} unit={match.chipUnit} pot /></span><span>{ui.potLines}</span></div></div>
      {match.shared.length > 0 && <div className="tv-shared">{match.shared.map((card, index) => <Card key={index + ':' + card} card={card}
        look={card === null ? 'back' : 'face'} label={cardLabel(card)} />)}</div>}
      <div className="tv-turn"><div>
        <h1>{actor ? text('turnOf', { name: name(actor.id) }) : match.phase === 'shared' ? ui.opening : match.phase === 'betting' ? ui.betsIn : ui.dealing}</h1>
        <p className="soft">{actor ? <Fragment>{owed ? text('toCall', { count: owed }) : ui.nothingToCall}
          {raiser && raiser !== actor ? '. ' + name(raiser.id) + ' ' + statusOf(match, raiser).toLowerCase() + '.' : ''}</Fragment> :
          match.phase === 'deal' ? text('startsFirst', { name: name(match.starter) }) : ''}</p></div>
        {actor && <Clock seconds={seconds} total={view.settings.turnSeconds} />}
      </div>
    </div>
    <Seats view={view} match={match} />
  </div><Moves match={match} /></main>;
}

export function Ranking({ view }: { view: View }) {
  const match = view.match!;
  const name = nameIn(view);
  return <ol className="ranking">{match.ranking!.map(row => <li key={row.id} className={row.place === 1 ? 'first' : ''}>
    <b aria-label={text('place', { place: row.place })}>{row.place}</b>
    <span><strong>{name(row.id)}</strong><Stack count={row.chips} unit={match.chipUnit} /></span>
    <span>{number(row.chips)}</span>
  </li>)}</ol>;
}
