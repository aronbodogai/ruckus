import { useEffect, useState } from 'react';
import type { Move, Options } from '../engine/game';
import type { MatchView, View } from '../shared/projection';
import type { Ack } from '../shared/protocol';
import type { Intent } from './link';
import { Card, Stack, useSecondsLeft } from './pieces';
import { Celebration, HandTag, handsAtReveal, winningCards } from './hands';
import { Moves } from './motion';
import { finalStory, nameIn, revealStory, statusOf } from './story';
import { Ranking } from './tv';
import { cardLabel, catalog, number, text } from './text';

const { ui } = catalog;
export type Command = (action: Intent) => Promise<Ack | undefined>;

function Seats({ view, match }: { view: View; match: MatchView }) {
  const name = nameIn(view);
  const open = match.phase === 'reveal';
  const hands = handsAtReveal(match);
  const lifts = winningCards(match);
  // Your own place comes last, after everyone whose card you can see.
  const players = [...match.players.filter(player => player.id !== view.seatId), ...match.players.filter(player => player.id === view.seatId)];
  return <ul className={players.length > 6 ? 'seats four' : 'seats'}>{players.map(player => {
    const own = player.id === view.seatId;
    const winner = match.result?.won.some(item => item.id === player.id);
    const look = !player.dealt ? 'back' : player.card === null ? own && !player.folded ? 'own' : own ? 'own dim' : 'back' : player.folded ? 'folded' : winner ? 'winner' : 'face';
    return <li key={player.id} data-seat={player.id} className={(own ? 'mine' : '') + (player.folded || !player.dealt ? ' dim' : '') + (match.actor === player.id ? ' active' : '')}>
      {player.dealt ? <Card card={player.card} look={look as 'face'} label={cardLabel(player.card)} lift={winner ? lifts.get(player.card!) : undefined} /> : <div className="card empty" />}
      <HandTag held={hands.get(player.id)} player={player} />
      <strong>{own ? ui.you : name(player.id)}</strong>
      <div className="holding"><Stack count={player.chips} unit={match.chipUnit} /><b>{number(player.chips)}</b></div>
      <small>{own && !open && player.dealt && !player.last && !player.allIn ? ui.hidden : statusOf(match, player)}</small>
    </li>;
  })}</ul>;
}

type Queued = { move: Move; toCall: number; at: string };
/** A move chosen ahead stands only while it costs what the player saw. A fold always stands. */
const stands = ({ move, toCall }: Queued, options: Options) =>
  move.type === 'fold' || toCall === options.toCall && (move.type !== 'raise' || move.by <= options.maxRaise);
/** Long enough for the table to see the move before it. */
const aheadMs = 600;

function Controls({ view, match, command, disabled }: { view: View; match: MatchView; command: Command; disabled: boolean }) {
  const mine = view.options;
  const options = mine ?? view.ahead;
  const me = match.players.find(player => player.id === view.seatId);
  const at = match.round + ':' + match.stage;
  const [raise, setRaise] = useState(1);
  const [sent, setSent] = useState(0);
  const [queued, setQueued] = useState<Queued | null>(null);
  const [dropped, setDropped] = useState<Move['type'] | null>(null);
  useEffect(() => { setRaise(1); setQueued(null); setDropped(null); }, [at]);
  function send(move: Move) {
    setSent(match.turn);
    setQueued(null);
    setDropped(null);
    setRaise(1);
    // A refused or lost move gives the buttons back.
    void command({ ...move, turn: match.turn }).then(ack => { if (!ack) setSent(0); });
  }
  useEffect(() => {
    if (!queued || !options || queued.at !== at) return;
    if (!stands(queued, options)) {
      setQueued(null);
      setDropped(queued.move.type);
      return;
    }
    if (!mine || disabled) return;
    const timer = setTimeout(() => send(queued.move), aheadMs);
    return () => clearTimeout(timer);
  }, [queued, match.turn, at, !mine, options?.toCall, options?.maxRaise, disabled]);

  if (!me || me.out) return <p className="note">{me ? ui.youOut : ui.watching}</p>;
  if (!options) {
    return <div className="controls waiting">
      <div className="buttons three">{[ui.fold, ui.check, ui.raise].map(label => <button key={label} type="button" disabled>{label}</button>)}</div>
      <p className="note">{ui.tilt}</p>
    </div>;
  }
  const max = options.maxRaise;
  const by = Math.min(raise, max);
  const busy = disabled || Boolean(mine) && sent === match.turn;
  const act = (move: Move) => {
    if (mine) return send(move);
    setDropped(null);
    // The same button again takes the choice back.
    setQueued(queued?.move.type === move.type ? null : { move, toCall: options.toCall, at });
  };
  const calling = options.canCheck ? ui.check : text(options.toCall === me.chips ? 'callAllIn' : 'call', { count: options.toCall });
  const chosen = queued?.move;
  const nameOf = (move: Move) => move.type === 'raise' ? text('raiseBy', { count: move.by }) : move.type === 'fold' ? ui.fold : calling;
  const step = (change: number) => {
    setRaise(by + change);
    if (chosen?.type === 'raise') setQueued(null);
  };
  const cap = max === 0 ? ui.noRaise : max === me.chips - options.toCall ? text('capOwn', { count: max }) :
    text(view.settings.cap === 'fixed' ? 'capFixed' : 'capStack', { count: max });
  const pressed = (type: Move['type']) => mine ? undefined : chosen?.type === type;
  const note = chosen ? text('queued', { move: nameOf(chosen) }) : dropped ? text(('dropped_' + dropped) as 'dropped_check') :
    mine ? cap : match.phase === 'deal' ? ui.tilt : ui.queueHint;
  return <div className={'controls' + (mine ? '' : ' ahead')}>
    {max > 0 && <div className="raise">
      <button type="button" className="step" aria-label={ui.raiseLess} disabled={busy || by <= 1} onClick={() => step(-1)}>−</button>
      <button type="button" className="main" disabled={busy} aria-pressed={pressed('raise')} onClick={() => act({ type: 'raise', by })}>{text('raiseBy', { count: by })}</button>
      <button type="button" className="step" aria-label={ui.raiseMore} disabled={busy || by >= max} onClick={() => step(1)}>+</button>
    </div>}
    {max > 5 && <input type="range" aria-label={text('raiseBy', { count: by })} min="1" max={max} value={by} disabled={busy} onChange={event => step(Number(event.target.value) - by)} />}
    <p className={dropped ? 'note dropped' : 'note'} role="status">{note}</p>
    <div className="buttons">
      <button type="button" className="fold" disabled={busy} aria-pressed={pressed('fold')} onClick={() => act({ type: 'fold' })}>{ui.fold}</button>
      <button type="button" className="light" disabled={busy} aria-pressed={pressed(options.canCheck ? 'check' : 'call')} onClick={() => act({ type: options.canCheck ? 'check' : 'call' })}>{calling}</button>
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
      <div>{match.shared.map((card, index) => <Card key={index + ':' + card} card={card} look={card === null ? 'back' : 'face'} label={cardLabel(card)} lift={winningCards(match).get(card!)} />)}</div></div>}
    <Seats view={view} match={match} />
    {story ? <div className="story">{story.lines.map(line => <p key={line}>{line}</p>)}<p>{text(last ? 'finalSoon' : 'nextRound', { count: seconds })}</p>
      <Ready view={view} match={match} command={command} disabled={disabled} /><Celebration match={match} /></div> : <>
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
