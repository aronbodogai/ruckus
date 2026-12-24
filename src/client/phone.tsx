import { useEffect, useState } from 'react';
import type { MatchView, View } from '../shared/projection';
import type { Ack } from '../shared/protocol';
import type { Intent } from './link';
import { Card, Stack, useSecondsLeft } from './pieces';
import { Moves } from './motion';
import { finalStory, nameIn, revealStory, statusOf } from './story';
import { Ranking } from './tv';
import { cardLabel, catalog, number, text } from './text';

const { ui } = catalog;
export type Command = (action: Intent) => Promise<Ack | undefined>;

function Seats({ view, match }: { view: View; match: MatchView }) {
  const name = nameIn(view);
  const open = match.phase === 'reveal';
  // Your own place comes last, after everyone whose card you can see.
  const players = [...match.players.filter(player => player.id !== view.seatId), ...match.players.filter(player => player.id === view.seatId)];
  return <ul className={players.length > 6 ? 'seats four' : 'seats'}>{players.map(player => {
    const own = player.id === view.seatId;
    const winner = match.result?.won.some(item => item.id === player.id);
    const look = !player.dealt ? 'back' : player.card === null ? own && !player.folded ? 'own' : own ? 'own dim' : 'back' : player.folded ? 'folded' : winner ? 'winner' : 'face';
    return <li key={player.id} data-seat={player.id} className={(own ? 'mine' : '') + (player.folded || !player.dealt ? ' dim' : '') + (match.actor === player.id ? ' active' : '')}>
      {player.dealt ? <Card card={player.card} look={look as 'face'} label={cardLabel(player.card)} /> : <div className="card empty" />}
      <strong>{own ? ui.you : name(player.id)}</strong>
      <div className="holding"><Stack count={player.chips} unit={match.chipUnit} /><b>{number(player.chips)}</b></div>
      <small>{own && !open && player.dealt && !player.last && !player.allIn ? ui.hidden : statusOf(match, player)}</small>
    </li>;
  })}</ul>;
}

function Controls({ view, match, command, disabled }: { view: View; match: MatchView; command: Command; disabled: boolean }) {
  const { options } = view;
  const me = match.players.find(player => player.id === view.seatId);
  const [raise, setRaise] = useState(1);
  const [sent, setSent] = useState(0);
  const max = options?.maxRaise ?? 0;
  useEffect(() => { setRaise(1); }, [match.turn]);
  if (!me || me.out) return <p className="note">{me ? ui.youOut : ui.watching}</p>;
  const busy = disabled || !options || sent === match.turn;
  const act = (action: { type: 'check' | 'call' | 'fold' } | { type: 'raise'; by: number }) => {
    setSent(match.turn);
    // A refused or lost move gives the buttons back.
    void command({ ...action, turn: match.turn }).then(ack => { if (!ack) setSent(0); });
  };
  if (!options) {
    return <div className="controls waiting">
      <div className="buttons three">{[ui.fold, ui.check, ui.raise].map(label => <button key={label} type="button" disabled>{label}</button>)}</div>
      <p className="note">{ui.tilt}</p>
    </div>;
  }
  const cap = max === 0 ? ui.noRaise : max === me.chips - options.toCall ? text('capOwn', { count: max }) :
    text(view.settings.cap === 'fixed' ? 'capFixed' : 'capStack', { count: max });
  return <div className="controls">
    {max > 0 && <div className="raise">
      <button type="button" className="step" aria-label={ui.raiseLess} disabled={busy || raise <= 1} onClick={() => setRaise(raise - 1)}>−</button>
      <button type="button" className="main" disabled={busy} onClick={() => act({ type: 'raise', by: Math.min(raise, max) })}>{text('raiseBy', { count: Math.min(raise, max) })}</button>
      <button type="button" className="step" aria-label={ui.raiseMore} disabled={busy || raise >= max} onClick={() => setRaise(raise + 1)}>+</button>
    </div>}
    {max > 5 && <input type="range" aria-label={text('raiseBy', { count: raise })} min="1" max={max} value={Math.min(raise, max)} disabled={busy} onChange={event => setRaise(Number(event.target.value))} />}
    <p className="note">{cap}</p>
    <div className="buttons">
      <button type="button" className="fold" disabled={busy} onClick={() => act({ type: 'fold' })}>{ui.fold}</button>
      <button type="button" className="light" disabled={busy} onClick={() => act({ type: options.canCheck ? 'check' : 'call' })}>
        {options.canCheck ? ui.check : text(options.toCall === me.chips ? 'callAllIn' : 'call', { count: options.toCall })}</button>
    </div>
    <p className="note">{match.shared.length ? ui.foldWarningAce : ui.foldWarning}</p>
  </div>;
}

export function Phone({ view, offset, command, disabled }: { view: View; offset: number; command: Command; disabled: boolean }) {
  const match = view.match!;
  const seconds = useSecondsLeft(match.deadline, offset);
  const name = nameIn(view);
  if (match.phase === 'finished') {
    const story = finalStory(view, match);
    return <section className="final"><p>{story.after}</p><h1>{story.title}</h1><Ranking view={view} />
      {view.host && <FinalControls view={view} command={command} disabled={disabled} />}</section>;
  }
  const mine = match.actor !== null && match.actor === view.seatId;
  const story = match.phase === 'reveal' ? revealStory(view, match) : null;
  const last = view.settings.end === 'rounds' && match.round >= view.settings.rounds || match.players.filter(player => !player.out).length < 2;
  const title = story ? story.headline : mine ? ui.yourTurn : match.actor ? text('thinkingAbout', { name: name(match.actor) }) :
    match.phase === 'shared' ? ui.opening : match.phase === 'betting' ? ui.betsIn : ui.dealing;
  const me = match.players.find(player => player.id === view.seatId);
  return <section className={'table' + (mine ? ' mine' : '') + (match.shared.length ? ' poker' : '')}>
    <div className="table-head"><h1 aria-live="polite">{title}</h1>
      {match.actor && <span className="time" aria-label={text('secondsLeft', { count: seconds })}>{'0:' + String(seconds).padStart(2, '0')}</span>}</div>
    {match.shared.length > 0 && <div className="shared" role="group" aria-label={ui.sharedCards}>
      <div>{match.shared.map((card, index) => <Card key={index + ':' + card} card={card} look={card === null ? 'back' : 'face'} label={cardLabel(card)} />)}</div></div>}
    <Seats view={view} match={match} />
    {story ? <div className="story">{story.lines.map(line => <p key={line}>{line}</p>)}<p>{text(last ? 'finalSoon' : 'nextRound', { count: seconds })}</p>
      <Ready view={view} match={match} command={command} disabled={disabled} /></div> : <>
      <div className="dock"><div className="facts"><span data-pot>{text('pot', { count: match.pot })}</span>{me && !me.out && <span>{text('youHave', { count: me.chips })}</span>}
        {view.options && <span>{view.options.canCheck ? ui.nothingToCall : text('toCall', { count: view.options.toCall })}</span>}</div>
      <Controls view={view} match={match} command={command} disabled={disabled} /></div>
      <Moves match={match} />
    </>}
  </section>;
}

/** Ends the reveal early once everyone who played has tapped it. */
function Ready({ view, match, command, disabled }: { view: View; match: MatchView; command: Command; disabled: boolean }) {
  const count = text('readyCount', { count: view.ready.length, total: view.awaited.length });
  if (!view.seatId || !view.awaited.includes(view.seatId)) return <p>{count}</p>;
  const done = view.ready.includes(view.seatId);
  return <><button type="button" className="ready" disabled={disabled || done} onClick={() => void command({ type: 'ready', round: match.round })}>{done ? ui.waitingOthers : ui.ready}</button>
    <p role="status">{count}</p></>;
}

function FinalControls({ view, command, disabled }: { view: View; command: Command; disabled: boolean }) {
  async function download() {
    const ack = await command({ type: 'export_game' });
    if (!ack?.replay) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(ack.replay, null, 2)], { type: 'application/json' }));
    const anchor = Object.assign(document.createElement('a'), { href: url, download: 'ruckus-' + view.code + '.json' });
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="buttons stacked">
    <button type="button" className="main" disabled={disabled} onClick={() => void command({ type: 'rematch' })}>{ui.rematch}</button>
    <button type="button" className="plain" disabled={disabled} onClick={() => void download()}>{ui.export}</button>
  </div>;
}
