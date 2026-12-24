import { useRef, useState } from 'react';
import { limits, maxSeats, minSeats, type NumberSetting, type Settings } from '../engine/settings';
import type { View } from '../shared/projection';
import type { Ack } from '../shared/protocol';
import { Camera, hasCamera } from './camera';
import { Dialog } from './dialog';
import { Invite } from './invite';
import type { Command } from './phone';
import { catalog, text } from './text';

const { ui } = catalog;
const choices = [['mode', ['classic', 'community']], ['end', ['rounds', 'elimination']], ['cap', ['stack', 'fixed', 'none']]] as const;

function numbersFor(settings: Settings): NumberSetting[] {
  const fixed = settings.end === 'rounds';
  return [...settings.cap === 'fixed' ? ['capChips'] as const : [], ...fixed ? ['rounds'] as const : [], 'startingChips', 'ante', 'turnSeconds', ...fixed ? ['comeback'] as const : []];
}

function SettingsPanel({ view, command, disabled }: { view: View; command: Command; disabled: boolean }) {
  // Quick taps build on the last tap, not on the server's last answer.
  const [draft, setDraft] = useState<{ settings: Settings; allowAgents: boolean } | null>(null);
  const latest = useRef(0);
  const { settings, allowAgents } = draft ?? view;
  function change(part: Partial<Settings>, agents = allowAgents) {
    const next = { settings: { ...settings, ...part }, allowAgents: agents };
    const mark = ++latest.current;
    setDraft(next);
    void command({ type: 'settings', ...next }).finally(() => { if (latest.current === mark) setDraft(null); });
  }
  return <section className="settings" aria-label={ui.settings}>
    {choices.map(([key, names]) => <div role="group" aria-label={ui[key]} key={key}>
      <span className="label">{ui[key]}</span>
      <div className="options">{(names as readonly (typeof names[number])[]).map(name => <button key={name} type="button" disabled={disabled}
        aria-pressed={settings[key] === name} onClick={() => change({ [key]: name })}>{ui[name]}</button>)}</div>
    </div>)}
    <div className="numbers">{numbersFor(settings).map(key => {
      const { min, max, step } = limits[key];
      const label = ui['set_' + key as 'set_ante'];
      const value = settings[key];
      return <div key={key}><span className="label">{label}</span><div>
        <button type="button" className="step" aria-label={text('less', { label })} disabled={disabled || value <= min} onClick={() => change({ [key]: Math.max(min, value - step) })}>−</button>
        <output aria-label={label}>{key === 'turnSeconds' ? text('secondsShort', { count: value }) : value}</output>
        <button type="button" className="step" aria-label={text('more', { label })} disabled={disabled || value >= max} onClick={() => change({ [key]: Math.min(max, value + step) })}>+</button>
      </div></div>;
    })}</div>
    <label className="toggle"><input type="checkbox" checked={allowAgents} disabled={disabled} onChange={event => change({}, event.target.checked)} />{ui.allowAgents}</label>
  </section>;
}

export function Lobby({ view, command, disabled, say }: { view: View; command: Command; disabled: boolean; say: (notice: string) => void }) {
  const [invite, setInvite] = useState(false);
  const [pair, setPair] = useState<Ack['pair']>();
  const [camera, setCamera] = useState(false);
  const closePair = () => { setPair(undefined); setCamera(false); };
  const me = view.seats.find(seat => seat.id === view.seatId);
  const ready = view.seats.length >= minSeats;
  return <section className="lobby">
    <h1>{view.host ? ui.lobbyHost : me ? text('lobbyGuest', { name: me.name }) : ui.lobbyWatch}</h1>
    <div className="code"><span>{ui.roomCode}</span><strong>{view.code}</strong></div>
    {view.host && <div className="buttons">
      <button type="button" className="light" onClick={() => setInvite(true)}>{ui.invite}</button>
      <button type="button" className="plain" disabled={disabled} onClick={() => void command({ type: 'pair_tv' }).then(ack => setPair(ack?.pair))}>{ui.connectTv}</button>
    </div>}
    <section aria-label={ui.players}>
      <p className="label row"><span>{ui.players}</span><span>{text('playerCount', { count: view.seats.length, max: maxSeats })}</span></p>
      {!view.seats.length && <p className="note">{ui.nobody}</p>}
      <ul className="roster">{view.seats.map(seat => <li key={seat.id}><strong>{seat.name}</strong>
        <span>{[seat.id === view.seatId && ui.you, seat.kind === 'agent' && ui.agent].filter(Boolean).join(', ')}</span>
        {view.host && seat.id !== view.seatId && <button type="button" className="step" aria-label={text('removeSeat', { name: seat.name })} disabled={disabled}
          onClick={() => void command({ type: 'remove_seat', seatId: seat.id })}>×</button>}
      </li>)}</ul>
      {view.host && <button type="button" className="plain add-bot" disabled={disabled || view.seats.length >= maxSeats} onClick={() => void command({ type: 'add_bot' })}>{ui.addBot}</button>}
    </section>
    {view.host ? <>
      <SettingsPanel view={view} command={command} disabled={disabled} />
      <div className="start"><p className="note">{ready ? ui.settingsLocked : ui.needPlayers}</p>
        <button type="button" className="main big" disabled={disabled || !ready} onClick={() => void command({ type: 'start' })}>{text('start', { count: view.seats.length })}</button></div>
    </> : <p className="note">{ui.waitHost}</p>}
    {invite && <Invite room={view.code} close={() => setInvite(false)} />}
    {pair && <Dialog title={ui.connectTv} close={closePair}>
      {camera ? <Camera found={screen => {
        closePair();
        void command({ type: 'link_tv', screen }).then(ack => { if (ack) say(ui.tvConnected); });
      }} /> : <>
        <p>{text('tvScan', { link: location.host + '/tv' })}</p>
        {hasCamera() && <button type="button" className="main big" onClick={() => setCamera(true)}>{ui.openCamera}</button>}
        <p>{ui.tvHelp}</p><p className="pair-code">{pair.code}</p>
      </>}
      <div className="buttons"><button type="button" className="plain" onClick={closePair}>{ui.close}</button></div>
    </Dialog>}
  </section>;
}
