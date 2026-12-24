import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ErrorCode, Role } from '../shared/protocol';
import { version } from '../../package.json';
import { Guide } from './guide';
import { Home, PairTv } from './home';
import { clearSession, loadSession, RoomError, useRoomSocket, type Session } from './link';
import { Lobby } from './lobby';
import { Phone, type Command } from './phone';
import { Tv, TvLobby } from './tv';
import { catalog, text } from './text';
import './fonts.css';
import './style.css';
import './tv.css';

const { ui, errors } = catalog;
const url = new URL(location.href);
const tv = url.pathname === '/tv';
const path = /^\/room\/([A-Z0-9]{5})$/.exec(url.pathname)?.[1];
const code = path ?? url.searchParams.get('room')?.toUpperCase() ?? '';
const role: Role = tv ? 'tv' : 'player';
const session = (tv || path) && code ? loadSession(code, role) : null;

function RoomScreen({ session, howTo }: { session: Session; howTo: (required: boolean) => void }) {
  const { snapshot, connection, error: serverError, send } = useRoomSocket(session);
  const [error, setError] = useState<ErrorCode | null>(null);
  const view = snapshot?.view;
  const seated = view?.role === 'player';
  const reveal = view?.match?.phase === 'reveal';
  useEffect(() => { if (seated && localStorage.getItem('ruckus:rules') !== '1') howTo(true); }, [seated]);
  useEffect(() => { document.body.classList.toggle('reveal', reveal && !tv); }, [reveal]);

  const command: Command = async action => {
    setError(null);
    try { return await send(action); } catch (reason) {
      setError(reason instanceof RoomError ? reason.code : 'INTERNAL');
      return undefined;
    }
  };
  function leave() {
    clearSession(session);
    location.assign(tv ? '/tv' : '/');
  }

  const shown = error ?? serverError;
  const state = connection !== 'connected' && <p className="connection" role="status">{ui[connection]}</p>;
  if (tv) {
    return <>{state}{connection === 'closed' && <button type="button" className="tv-leave" onClick={leave}>{ui.pairTitle}</button>}
      {view && (view.match ? <Tv view={view} offset={snapshot.offset} /> : <TvLobby view={view} />)}</>;
  }
  const disabled = connection !== 'connected';
  return <main className="room">
    <nav><span>{view?.match ? view.code + ' · ' + (view.settings.end === 'rounds' ? text('roundOf', { round: view.match.round, total: view.settings.rounds }) : text('roundOnly', { round: view.match.round })) : ui.brand}</span>
      <button type="button" onClick={() => howTo(false)}>{ui.howTo}</button>
      {(!view?.match || view.match.phase === 'finished' || connection === 'closed' || !seated) && <button type="button" onClick={leave}>{ui.leave}</button>}</nav>
    {state}
    {shown && <p className="error" role="alert">{errors[shown]}</p>}
    {view && (view.match ? <Phone view={view} offset={snapshot.offset} command={command} disabled={disabled} /> : <Lobby view={view} command={command} disabled={disabled} />)}
  </main>;
}

function App() {
  const [guide, setGuide] = useState<'open' | 'required' | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const report = () => {
      console.error(JSON.stringify({ room: code, code: 'INTERNAL' }));
      setFailed(true);
    };
    window.addEventListener('error', report);
    window.addEventListener('unhandledrejection', report);
    return () => {
      window.removeEventListener('error', report);
      window.removeEventListener('unhandledrejection', report);
    };
  }, []);
  return <>
    {failed && <p className="error toast" role="alert">{errors.INTERNAL} (INTERNAL)</p>}
    {session ? <RoomScreen session={session} howTo={required => setGuide(required ? 'required' : 'open')} /> :
      tv ? <PairTv /> : <><Home code={code} howTo={() => setGuide('open')} /><footer>{ui.brand} · {text('version', { version })} · <a href="https://github.com/aronbodogai/ruckus">{ui.source}</a></footer></>}
    {guide && <Guide required={guide === 'required'} close={() => { localStorage.setItem('ruckus:rules', '1'); setGuide(null); }} />}
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
