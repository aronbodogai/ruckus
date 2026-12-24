import { useEffect, useRef, useState } from 'react';
import { Dialog } from './dialog';
import { Card, Stack } from './pieces';
import { catalog, fill, text } from './text';

const { ui, ex, scenes, guide, rules } = catalog;
type Scene = keyof typeof ex;
const order = Object.keys(ex) as Scene[];
/** Recorded clips are bundled when they exist. A scene without one runs for the time it takes to read its caption. */
const clips = import.meta.glob<string>('./narration/en/*.mp3', { eager: true, query: '?url', import: 'default' });
const clipOf = (scene: Scene) => clips['./narration/en/' + scene + '.mp3'];
const readingSeconds = (caption: string) => Math.max(5, caption.length / 14);

export function Guide({ required, close }: { required: boolean; close: () => void }) {
  const [written, setWritten] = useState(false);
  return <Dialog title={ui.howTo} close={close} required={required}>
    <div className="options" role="group" aria-label={ui.howTo}>
      <button type="button" aria-pressed={!written} onClick={() => setWritten(false)}>{guide.animated}</button>
      <button type="button" aria-pressed={written} onClick={() => setWritten(true)}>{guide.written}</button>
    </div>
    {written ? <div className="written">{rules.map(section => <section key={section.title}><h3>{section.title}</h3>
      {section.text.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</section>)}</div> : <Walkthrough />}
    <div className="buttons"><button type="button" className="light" onClick={close}>{required ? ui.gotIt : ui.close}</button></div>
  </Dialog>;
}

function Walkthrough() {
  const audio = useRef<HTMLAudioElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [length, setLength] = useState(0);
  const [failed, setFailed] = useState(false);
  const [muted, setMuted] = useState(false);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = order[index]!;
  const clip = failed ? undefined : clipOf(scene);
  const duration = clip ? length || readingSeconds(ex[scene]) : readingSeconds(ex[scene]);
  const over = elapsed >= duration;

  function show(next: number, play = playing) {
    setIndex(next);
    setElapsed(0);
    setLength(0);
    setFailed(false);
    setPlaying(play);
  }
  function finish() {
    if (index + 1 < order.length) show(index + 1, true);
    else {
      setElapsed(duration);
      setPlaying(false);
    }
  }
  useEffect(() => {
    if (!playing || clip) return;
    const timer = setInterval(() => setElapsed(value => value + 0.1), 100);
    return () => clearInterval(timer);
  }, [playing, clip, index]);
  useEffect(() => { if (playing && !clip && over) finish(); });
  useEffect(() => {
    const media = audio.current;
    if (!media) return;
    if (playing) void media.play().catch(() => { if (media.isConnected) setFailed(true); });
    else media.pause();
  }, [playing, index, clip]);

  // Before the first Play, and with reduced motion, the scene shows its finished state.
  const progress = still || elapsed === 0 && !playing ? 1 : Math.min(1, elapsed / duration);
  return <div className="walkthrough">
    {clip && <audio key={clip} ref={audio} src={clip} muted={muted} preload="auto" onLoadedMetadata={event => setLength(event.currentTarget.duration)}
      onTimeUpdate={event => setElapsed(event.currentTarget.currentTime)} onEnded={finish} onError={() => setFailed(true)} />}
    <div className="label row"><h3>{scenes[scene]}</h3><span>{fill(guide.scene, { at: index + 1, total: order.length })}</span></div>
    <div className={'stage' + (still ? ' still' : '')} aria-hidden="true" key={scene}><Stage scene={scene} at={progress} /></div>
    <p className="caption" aria-live="polite">{ex[scene]}</p>
    <progress aria-label={guide.progress} max={duration} value={Math.min(elapsed, duration)} />
    <div className="dots" role="group" aria-label={guide.choose}>{order.map((item, at) => <button key={item} type="button" aria-label={scenes[item]} aria-current={at === index ? 'step' : undefined}
      onClick={() => show(at)}><i /></button>)}</div>
    <div className="buttons three">
      <button type="button" className="plain" disabled={index === 0} onClick={() => show(index - 1)}>{guide.previous}</button>
      <button type="button" className="main" onClick={() => { if (over && !playing) show(index + 1 < order.length ? index : 0, true); else setPlaying(!playing); }}>
        {playing ? guide.pause : over ? guide.replay : guide.play}</button>
      <button type="button" className="plain" disabled={index === order.length - 1} onClick={() => show(index + 1)}>{guide.next}</button>
    </div>
    {Object.keys(clips).length > 0 && <button type="button" className="quiet" aria-pressed={muted} onClick={() => setMuted(!muted)}>{muted ? guide.unmute : guide.mute}</button>}
    {failed && <p className="note" role="status">{guide.captionsOnly}</p>}
  </div>;
}

type Shown = { name: string; card: number | null; look?: 'face' | 'own' | 'winner' | 'folded' | 'back'; note?: string; chips?: number };
const Row = ({ shown }: { shown: Shown[] }) => <div className="stage-row">{shown.map(item => <div key={item.name}>
  <Card card={item.card} look={item.look} label="" />{item.chips !== undefined && <Stack count={item.chips} unit={1} />}
  <strong>{item.name}</strong><small>{item.note ?? '\u00a0'}</small></div>)}</div>;

/** Draws a scene at a point between its start (0) and end (1). */
function Stage({ scene, at }: { scene: Scene; at: number }) {
  const early = at < 0.45;
  const late = at > 0.75;
  const you = guide.you;
  switch (scene) {
    case 's1':
      return <Row shown={[{ name: 'Ada', card: 4 }, { name: 'Ben', card: 9 }, { name: 'Cleo', card: 6 }, { name: you, card: null, look: 'own', note: ui.hidden }]} />;
    case 's2':
      return <><Row shown={[{ name: 'Ben', card: 9, look: late ? 'folded' : 'face', note: late ? ui.st_fold : ui.st_check, chips: 12 },
        { name: you, card: null, look: 'own', chips: early ? 14 : 9, note: early ? ui.st_thinking : text('st_raise', { count: 5 }) }]} />
        <div className="stage-moves">{[ui.check, ui.call.replace(/ .*/, ''), ui.raise, ui.fold].map(move => <span key={move} className={!early && move === ui.raise ? 'on' : ''}>{move}</span>)}</div></>;
    case 's3':
      return <><Row shown={[{ name: 'Ada', card: 4 }, { name: you, card: late ? 10 : null, look: late ? 'folded' : 'own', chips: late ? 6 : 16, note: early ? ui.st_thinking : late ? text('st_penalty', { count: 10 }) : ui.st_fold }]} />
        <p className={'stage-call' + (late ? ' on' : '')}>{guide.extra}</p></>;
    case 's4':
      return <Row shown={[['Ada', 4], ['Ben', 9], ['Cleo', 6], [you, 7]].map(([name, card]) => ({ name: name as string, card: early ? null : card as number,
        look: early ? 'back' as const : late && card === 9 ? 'winner' as const : 'face' as const, chips: late && card === 9 ? 20 : 6, note: late && card === 9 ? ui.st_winner : undefined }))} />;
    case 's5':
      return <><div className="stage-shared"><span>{guide.shared}</span><div>{[53, 62, 71, 90, 133].map((card, place) => {
        const open = at * 7 > place + 1;
        return <Card key={card} card={open ? card : null} look={open ? 'face' : 'back'} label="" />;
      })}</div></div>
        <Row shown={[{ name: 'Ada', card: 141, note: late ? guide.highCard : undefined }, { name: 'Ben', card: 132, note: late ? guide.pair : undefined }, { name: 'Cleo', card: 80, look: late ? 'winner' : 'face', note: late ? guide.straight : undefined }]} /></>;
    case 's6':
      return <div className="stage-ranks">{([['Cleo', 34], [you, 21], ['Ada', 5]] as const).map(([name, chips], place) => <div key={name} className={late && place === 0 ? 'on' : ''}>
        <b>{place + 1}</b><strong>{name}</strong><Stack count={Math.max(1, Math.round(10 + (chips - 10) * at))} unit={1} /></div>)}</div>;
  }
}
