// Plays five rooms at once over WebSockets, the first with 8 players, 8 spectators and a TV, and times how long an
// action takes to reach every connected screen (NFR-PERF-1, NFR-CAP-1, NFR-CAP-2).
//   node scripts/load.mjs [http://localhost:5173]
import assert from 'node:assert/strict';

const origin = process.argv[2] ?? 'http://localhost:5173';
const run = Date.now();
const times = [];
let moves = 0;

async function admit(path, data, who) {
  const response = await fetch(origin + '/api/' + path, { method: 'POST', body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': 'load-' + run + '-' + who } });
  const result = await response.json();
  assert.equal(response.status, 201, JSON.stringify(result));
  return result;
}

function connect({ room, token }, onView) {
  const socket = new WebSocket(origin.replace('http', 'ws') + '/api/rooms/' + room + '/socket');
  const acks = new Map();
  let seq = 0;
  return new Promise((resolve, reject) => {
    socket.onerror = reject;
    socket.onopen = () => socket.send(JSON.stringify({ type: 'auth', token }));
    const peer = {
      close: () => socket.close(),
      send: action => new Promise(done => { acks.set(++seq, done); socket.send(JSON.stringify({ ...action, seq })); }),
    };
    socket.onmessage = event => {
      const frame = JSON.parse(event.data);
      if (frame.view) { peer.view = frame.view; onView(frame.view); }
      acks.get(frame.seq)?.(frame);
      resolve(peer);
    };
  });
}

async function playRoom(index, seats, spectators) {
  const pending = new Map();
  let screens = 0;
  // An action counts as done when the last screen has shown its revision.
  const onView = view => {
    const item = pending.get(view.revision) ?? { count: 0 };
    item.count++;
    item.last = performance.now();
    pending.set(view.revision, item);
  };
  const names = Array.from({ length: seats }, (_, seat) => 'Player ' + (seat + 1));
  const admissions = [await admit('rooms', { name: names[0] }, index)];
  const { room } = admissions[0];
  for (const name of names.slice(1)) admissions.push(await admit('join', { room, name }, index));
  for (let count = 0; count < spectators; count++) admissions.push(await admit('watch', { room }, index + '-watch'));
  const peers = await Promise.all(admissions.map(admission => connect(admission, onView)));
  if (spectators) {
    const { pair } = await peers[0].send({ type: 'pair_tv' });
    peers.push(await connect(await admit('pair', { code: pair.code }, index + '-tv'), onView));
  }
  screens = peers.length;
  const settings = { ...peers[0].view.settings, rounds: 3, mode: 'community' };
  assert.equal((await peers[0].send({ type: 'settings', settings, allowAgents: true })).type, 'ack');
  assert.equal((await peers[0].send({ type: 'start' })).type, 'ack');
  while (peers[0].view.match.phase !== 'finished') {
    const peer = peers.find(item => item.view.options);
    if (!peer) { await new Promise(resolve => setTimeout(resolve, 20)); continue; }
    const { options, match } = peer.view;
    const type = moves % 9 === 4 && options.maxRaise ? 'raise' : options.canCheck ? 'check' : 'call';
    const started = performance.now();
    const ack = await peer.send({ type, turn: match.turn, ...(type === 'raise' ? { by: 1 } : {}) });
    assert.equal(ack.type, 'ack', JSON.stringify(ack));
    while (pending.get(ack.view.revision).count < screens) await new Promise(resolve => setTimeout(resolve, 1));
    times.push(pending.get(ack.view.revision).last - started);
    moves++;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  for (const peer of peers) peer.close();
  return { room, seats, screens };
}

const rooms = await Promise.all([[8, 8], [8, 0], [4, 0], [4, 0], [4, 0]].map(([seats, spectators], index) => playRoom(index, seats, spectators)));
times.sort((left, right) => left - right);
const p95 = times[Math.floor(times.length * 0.95)];
console.log(JSON.stringify({ rooms, moves, p50ms: Math.round(times[Math.floor(times.length / 2)]), p95ms: Math.round(p95), maxMs: Math.round(times.at(-1)) }));
assert.ok(p95 <= 500, 'p95 is over 500 ms');
