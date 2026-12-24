import { env } from 'cloudflare:workers';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../src/worker';
import type { Env } from '../src/worker/env';
import type { Ack, Admission, ScreenMessage, ServerMessage, Snapshot } from '../src/shared/protocol';
import type { View } from '../src/shared/projection';
import { replayMatch, type Match } from '../src/engine/game';
import { defaultSettings, type Settings } from '../src/engine/settings';

const bindings = env as Env;
const origin = 'http://ruckus.test';

function request(path: string, data?: object, headers?: HeadersInit) {
  return worker.fetch(new Request(origin + path, { method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, headers }), bindings);
}

async function post(path: string, data: object, actor: string): Promise<Admission> {
  const response = await request(path, data, { 'CF-Connecting-IP': actor });
  const result = await response.json();
  expect(response.status, JSON.stringify(result)).toBe(201);
  return result as Admission;
}

async function connect({ room, token }: Admission) {
  const response = await request('/api/rooms/' + room + '/socket', undefined, { Upgrade: 'websocket' });
  expect(response.status).toBe(101);
  const ws = response.webSocket!;
  const frames: ServerMessage[] = [];
  let waiter: { seq?: number; resolve: (frame: ServerMessage) => void } | null = null;
  ws.addEventListener('message', event => {
    const frame = JSON.parse(String(event.data)) as ServerMessage;
    frames.push(frame);
    if (waiter && (waiter.seq === undefined || frame.type !== 'view' && (frame.seq ?? waiter.seq) === waiter.seq)) {
      waiter.resolve(frame);
      waiter = null;
    }
  });
  ws.accept();
  let sequence = 0;
  const raw = (message: { seq?: number }) => new Promise<ServerMessage>(resolve => {
    waiter = { seq: message.seq, resolve };
    ws.send(JSON.stringify(message));
  });
  const first = await raw({ type: 'auth', token } as object);
  expect(first).toMatchObject({ type: 'view' });
  return { ws, frames, raw, send: (message: object) => raw({ ...message, seq: ++sequence }),
    view: () => (frames.findLast(frame => frame.type !== 'error') as Snapshot | Ack).view };
}
type Peer = Awaited<ReturnType<typeof connect>>;

const pause = () => new Promise(resolve => setTimeout(resolve, 15));

async function editMatch(room: string, change: (match: Match) => void) {
  await runInDurableObject(bindings.ROOMS.getByName(room), (_, state) => {
    const stored = JSON.parse(state.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id=1').one().value);
    change(stored.match);
    state.storage.sql.exec('UPDATE snapshot SET value=? WHERE id=1', JSON.stringify(stored));
  });
}
/** Lets the current deadline pass and runs the alarm. */
async function timeout(room: string) {
  await editMatch(room, match => { match.deadline = Date.now() - 1; });
  expect(await runDurableObjectAlarm(bindings.ROOMS.getByName(room))).toBe(true);
  await pause();
}

async function seatTable(names: string[], settings: Partial<Settings> = {}) {
  const actor = crypto.randomUUID();
  const admissions = [await post('/api/rooms', { name: names[0] }, actor)];
  const { room } = admissions[0]!;
  for (const name of names.slice(1)) admissions.push(await post('/api/join', { room, name }, actor));
  const watcher = await connect(await post('/api/watch', { room }, actor));
  const players = new Map<string, Peer>();
  for (const admission of admissions) players.set(admission.seatId!, await connect(admission));
  const host = players.get(admissions[0]!.seatId!)!;
  expect(await host.send({ type: 'settings', settings: { ...defaultSettings, ...settings }, allowAgents: true })).toMatchObject({ type: 'ack' });
  return { actor, room, admissions, players, host, watcher, all: [watcher, ...players.values()], ids: admissions.map(item => item.seatId!) };
}
const cards = (view: View) => view.match!.players.map(player => player.card);

describe('room runtime', () => {
  it('plays to the end without leaking a card, survives eviction, exports a replay and rematches', async () => {
    const { room, players, host, watcher, all, ids, admissions, actor } = await seatTable(['Ada', 'Ben', 'Cleo'], { rounds: 3, mode: 'community' });
    expect(await players.get(ids[1]!)!.send({ type: 'start' })).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(await host.send({ type: 'start' })).toMatchObject({ type: 'ack', view: { match: { phase: 'deal', round: 1 } } });
    expect(await (await request('/api/join', { room, name: 'Late' }, { 'CF-Connecting-IP': actor })).json()).toMatchObject({ code: 'ROOM_LOCKED' });
    await pause();
    // Everyone sees the other cards, never their own. A watcher sees none.
    for (const [id, peer] of players) {
      expect(cards(peer.view()).map(card => card === null)).toEqual(ids.map(other => other === id));
    }
    expect(cards(watcher.view())).toEqual([null, null, null]);

    let steps = 0;
    while (host.view().match!.phase !== 'finished' && steps++ < 160) {
      const { match } = host.view();
      if (match!.phase !== 'betting') { await timeout(room); continue; }
      const actorPeer = players.get(match!.actor!)!;
      const other = players.get(ids.find(id => id !== match!.actor)!)!;
      const { options } = actorPeer.view();
      expect(other.view().options).toBeNull();
      if (steps === 2) {
        expect(await other.send({ type: 'check', turn: match!.turn })).toMatchObject({ code: 'NOT_YOUR_TURN' });
        expect(await watcher.send({ type: 'fold', turn: match!.turn })).toMatchObject({ code: 'UNAUTHORIZED' });
        expect(await actorPeer.send({ type: 'check', turn: match!.turn + 1 })).toMatchObject({ code: 'STALE_TURN' });
        expect(await actorPeer.send({ type: 'raise', turn: match!.turn, by: 1999 })).toMatchObject({ code: 'RAISE_TOO_BIG', params: { max: options!.maxRaise } });
        await evictDurableObject(bindings.ROOMS.getByName(room));
        const raise = { type: 'raise', turn: match!.turn, by: 2, seq: 90_000 };
        expect(await actorPeer.raw(raise)).toMatchObject({ type: 'ack' });
        expect(await actorPeer.raw(raise)).toMatchObject({ code: 'ALREADY_APPLIED' });
        const again = await connect(admissions[ids.indexOf(match!.actor!)]!);
        expect(cards(again.view())[ids.indexOf(match!.actor!)]).toBeNull();
        expect(again.view().match!.topBet).toBe(2);
        again.ws.close();
        // Later commands on this socket need higher numbers than the one used above.
        actorPeer.send = message => actorPeer.raw({ ...message, seq: Date.now() * 10 + steps });
      } else {
        expect(await actorPeer.send({ type: options!.canCheck ? 'check' : 'call', turn: match!.turn })).toMatchObject({ type: 'ack' });
      }
      await pause();
    }
    const last = host.view();
    expect(last.match).toMatchObject({ phase: 'finished', round: 3 });
    expect(last.match!.ranking).toHaveLength(3);

    for (const [id, peer] of [...players, [null, watcher] as const]) {
      for (const frame of peer.frames) {
        expect(JSON.stringify(frame)).not.toMatch(/"seed"|token|sequences/);
        if (frame.type === 'error' || !frame.view.match || ['reveal', 'finished'].includes(frame.view.match.phase)) continue;
        for (const player of frame.view.match.players) if (id === null || player.id === id) expect(player.card).toBeNull();
        const { shared, stage, phase } = frame.view.match;
        // No shared card is sent before it opens on the table.
        expect(shared.filter(card => card !== null)).toHaveLength([0, 3, 4, 5][phase === 'shared' ? stage : stage - 1]!);
      }
    }
    const exported = await host.raw({ type: 'export_game', seq: Date.now() * 20 } as object);
    if (exported.type !== 'ack' || !exported.replay) return expect.unreachable();
    expect(replayMatch(exported.replay)).toMatchObject({ phase: 'finished', players: last.match!.players.map(({ id, chips }) => ({ id, chips })) });
    expect(await host.raw({ type: 'rematch', seq: Date.now() * 21 } as object)).toMatchObject({ type: 'ack', view: { match: null, settings: { rounds: 3, mode: 'community' } } });
    expect(await host.raw({ type: 'start', seq: Date.now() * 22 } as object)).toMatchObject({ type: 'ack', view: { match: { round: 1 } } });
    for (const peer of all) peer.ws.close();
  }, 30_000);

  it.each([['classic', 10], ['community', 141]] as const)('keeps the costly fold secret until the reveal in %s, and folds or checks for an offline phone', async (mode, costly) => {
    const { room, players, host, watcher, all, ids } = await seatTable(['Ada', 'Ben', 'Cleo'], { mode });
    await host.send({ type: 'start' });
    await editMatch(room, match => {
      match.starter = ids[1]!;
      (mode === 'classic' ? [4, costly, 7] : [40, costly, 70]).forEach((card, index) => { match.players[index]!.card = card; });
    });
    await timeout(room);
    const ben = players.get(ids[1]!)!;
    const before = ben.frames.length;
    const seen = watcher.frames.length;
    ben.ws.close();
    // Ben is offline and has nothing to call, so the timer checks for him.
    await timeout(room);
    expect(watcher.view().match!.players[1]!.last).toMatchObject({ type: 'check', timedOut: true });
    await players.get(ids[2]!)!.send({ type: 'raise', turn: watcher.view().match!.turn, by: 3 });
    await pause();
    await host.send({ type: 'call', turn: watcher.view().match!.turn });
    await pause();
    await timeout(room);
    // In Community cards the others still check through the flop, turn and river.
    for (let step = 0; step < 12 && watcher.view().match!.phase !== 'reveal'; step++) await timeout(room);
    const reveal = watcher.view().match!;
    expect(reveal).toMatchObject({ phase: 'reveal', result: { penalties: [{ id: ids[1], amount: 10 }] } });
    expect(reveal.players[1]!.last).toMatchObject({ type: 'fold', timedOut: true });
    expect(reveal.players[1]).toMatchObject({ chips: 19, card: costly });
    for (const frame of [...watcher.frames.slice(seen, -1), ...ben.frames.slice(before)]) {
      if (frame.type === 'error') continue;
      expect(frame.view.match!.players[1]!.card).toBeNull();
      expect(frame.view.match!.players[1]!.chips).toBe(29);
      expect(frame.view.match!.result).toBeNull();
    }
    for (const peer of all) peer.ws.close();
  });

  it('shows a player who is out only what the TV shows', async () => {
    const { room, players, host, all, ids } = await seatTable(['Ada', 'Ben', 'Cleo'], { end: 'elimination' });
    await host.send({ type: 'start' });
    await editMatch(room, match => {
      match.phase = 'reveal';
      match.players[2]!.chips = 0;
      match.players[2]!.outRound = 1;
    });
    await timeout(room);
    expect(cards(players.get(ids[2]!)!.view())).toEqual([null, null, null]);
    expect(cards(host.view())).toEqual([null, expect.any(Number), null]);
    for (const peer of all) peer.ws.close();
  });

  it('runs the lobby: removal, agents, one TV and a host without a seat', async () => {
    const { room, players, host, all, ids, actor } = await seatTable(['Ada', 'Ben']);
    expect(await host.send({ type: 'rematch' })).toMatchObject({ code: 'NOT_FINISHED' });
    expect(await host.send({ type: 'remove_seat', seatId: ids[1] })).toMatchObject({ type: 'ack' });
    await pause();
    expect(players.get(ids[1]!)!.frames.at(-1)).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(await host.send({ type: 'remove_seat', seatId: ids[1] })).toMatchObject({ code: 'SEAT_MISSING' });
    expect(await host.send({ type: 'start' })).toMatchObject({ code: 'TOO_FEW_SEATS' });
    const codes = [await host.send({ type: 'pair_tv' }), await host.send({ type: 'pair_tv' })].map(ack => ack.type === 'ack' ? ack.pair!.code : '');
    const first = await connect(await post('/api/pair', { code: codes[0] }, actor));
    expect(await (await request('/api/pair', { code: codes[0] }, { 'CF-Connecting-IP': actor })).json()).toMatchObject({ code: 'PAIR_EXPIRED' });
    const second = await connect(await post('/api/pair', { code: codes[1] }, actor));
    await pause();
    expect(first.frames.at(-1)).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(second.view().role).toBe('tv');
    expect(await host.send({ type: 'settings', settings: defaultSettings, allowAgents: false })).toMatchObject({ view: { allowAgents: false } });
    expect(await tool('join_room', { room, name: 'Robot' }, actor)).toMatchObject({ code: 'AGENTS_DISABLED' });
    expect(await host.send({ type: 'remove_seat', seatId: ids[0] })).toMatchObject({ view: { role: 'host', host: true, seatId: null, seats: [] } });
    for (const peer of [...all, first, second]) peer.ws.close();
  });

  it('ends the reveal at once when everyone who played is ready', async () => {
    const { room, host, players, ids, all, watcher } = await seatTable(['Ada', 'Ben']);
    await host.send({ type: 'add_bot' });
    await host.send({ type: 'start' });
    const [ada, ben] = ids.map(id => players.get(id)!) as [Peer, Peer];
    expect(await ada.send({ type: 'ready', round: 1 })).toMatchObject({ code: 'WRONG_PHASE' });
    await editMatch(room, match => { match.starter = ids[0]!; });
    for (let step = 0; step < 20 && host.view().match!.phase !== 'reveal'; step++) await timeout(room);
    expect(host.view()).toMatchObject({ match: { phase: 'reveal' }, ready: [], awaited: ids });
    expect(await watcher.send({ type: 'ready', round: 1 })).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(await ada.send({ type: 'ready', round: 2 })).toMatchObject({ code: 'WRONG_PHASE' });
    for (let tap = 0; tap < 2; tap++) expect(await ada.send({ type: 'ready', round: 1 })).toMatchObject({ view: { ready: [ids[0]], match: { phase: 'reveal' } } });
    await pause();
    expect(watcher.view().ready).toEqual([ids[0]]);
    expect(await ben.send({ type: 'ready', round: 1 })).toMatchObject({ view: { ready: [], match: { phase: 'deal', round: 2 } } });
    await pause();
    expect(watcher.view().match).toMatchObject({ phase: 'deal', round: 2 });
    for (const peer of [...all, watcher]) peer.ws.close();
  });

  it('returns a game stored under the old Community cards rules to the lobby', async () => {
    const { room, host, all } = await seatTable(['Ada', 'Ben']);
    await host.send({ type: 'start' });
    await editMatch(room, match => { delete (match as Partial<Match>).opened; });
    expect(await host.send({ type: 'start' })).toMatchObject({ type: 'ack', view: { match: { round: 1 } } });
    for (const peer of all) peer.ws.close();
  });

  it('fills the table with bots that move by themselves and can be removed', async () => {
    const { room, host, all, watcher } = await seatTable(['Ada']);
    for (let count = 0; count < 7; count++) expect(await host.send({ type: 'add_bot' })).toMatchObject({ type: 'ack' });
    expect(await host.send({ type: 'add_bot' })).toMatchObject({ code: 'ROOM_FULL' });
    expect(new Set(host.view().seats.map(seat => seat.name)).size).toBe(8);
    for (const seat of host.view().seats.slice(3)) await host.send({ type: 'remove_seat', seatId: seat.id });
    expect(host.view().seats.map(seat => seat.kind)).toEqual(['human', 'bot', 'bot']);
    await host.send({ type: 'start' });
    expect(await host.send({ type: 'add_bot' })).toMatchObject({ code: 'WRONG_PHASE' });
    await timeout(room);
    const bots = new Set(host.view().seats.filter(seat => seat.kind === 'bot').map(seat => seat.id));
    let botMoves = 0;
    while (host.view().match!.phase === 'betting') {
      const { actor, turn } = host.view().match!;
      if (!bots.has(actor!)) {
        await host.send(host.view().options!.canCheck ? { type: 'check', turn } : { type: 'call', turn });
        continue;
      }
      // The alarm is set for the bot, not for the end of the turn.
      const due = await runInDurableObject(bindings.ROOMS.getByName(room), (_, state) => state.storage.getAlarm());
      expect(due! - host.view().match!.deadline! + 20_000).toBeLessThanOrEqual(3000);
      await editMatch(room, match => { match.deadline = Date.now() + 15_000; });
      await runDurableObjectAlarm(bindings.ROOMS.getByName(room));
      await pause();
      expect(host.view().match!.turn === turn && host.view().match!.phase === 'betting').toBe(false);
      expect(host.view().match!.players.find(player => player.id === actor)!.last?.timedOut).toBe(false);
      botMoves++;
    }
    expect(botMoves).toBeGreaterThanOrEqual(2);
    for (const peer of [...all, watcher]) peer.ws.close();
  });

  it('connects a waiting TV when the host scans it', async () => {
    const { host, all, watcher } = await seatTable(['Ada']);
    expect((await request('/api/screen')).status).toBe(426);
    const response = await request('/api/screen', undefined, { Upgrade: 'websocket', 'CF-Connecting-IP': crypto.randomUUID() });
    const socket = response.webSocket!;
    const heard: ScreenMessage[] = [];
    socket.addEventListener('message', event => heard.push(JSON.parse(String(event.data)) as ScreenMessage));
    socket.accept();
    await pause();
    const screen = heard[0]!.type === 'screen' ? heard[0]!.id : '';
    expect(screen).toMatch(/^[0-9a-f]{32}$/);
    expect(await watcher.send({ type: 'link_tv', screen })).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(await host.send({ type: 'link_tv', screen: '0'.repeat(32) })).toMatchObject({ code: 'PAIR_EXPIRED' });
    const ack = await host.send({ type: 'link_tv', screen });
    expect(ack).toMatchObject({ type: 'ack' });
    await pause();
    const paired = heard[1]!;
    if (paired.type !== 'paired') throw new Error('The TV was not connected');
    // Only the TV gets its credential, not the phone that scanned it.
    expect(JSON.stringify(ack)).not.toContain(paired.admission.token);
    const tv = await connect(paired.admission);
    expect(tv.view()).toMatchObject({ role: 'tv', host: false, seatId: null });
    expect(await host.send({ type: 'link_tv', screen })).toMatchObject({ code: 'PAIR_EXPIRED' });
    for (const peer of [...all, watcher, tv]) peer.ws.close();
  });

  it('validates input and limits socket messages', async () => {
    expect(await (await request('/api/join', { room: [], name: false })).json()).toMatchObject({ code: 'BAD_INPUT' });
    const peer = await connect(await post('/api/rooms', {}, crypto.randomUUID()));
    for (const message of [{ type: 'raise', turn: 1, by: 0, seq: 1 }, { type: 'raise', turn: 1, by: 1.5, seq: 1 }, { type: 'nope' }, { type: 'check', turn: 1 },
      { type: 'settings', settings: { ...defaultSettings, capChips: 51 }, allowAgents: true, seq: 1 }]) {
      expect(await peer.raw(message)).toMatchObject({ code: 'BAD_INPUT' });
    }
    for (let index = 0; index < 23; index++) peer.ws.send('bad json');
    await new Promise(resolve => setTimeout(resolve, 120));
    expect(peer.frames.filter(frame => frame.type === 'error' && frame.code === 'RATE_LIMIT').length).toBeGreaterThanOrEqual(8);
    peer.ws.close();
  });

  it('enforces a rolling limit and a maximum of three open rooms', async () => {
    const headers = { 'CF-Connecting-IP': crypto.randomUUID() };
    for (let attempt = 0; attempt < 3; attempt++) expect((await request('/api/rooms', {}, headers)).status).toBe(201);
    expect(await (await request('/api/rooms', {}, headers)).json()).toMatchObject({ code: 'ROOM_LIMIT' });
    for (let attempt = 4; attempt < 10; attempt++) await request('/api/rooms', {}, headers);
    expect(await (await request('/api/rooms', {}, headers)).json()).toMatchObject({ code: 'RATE_LIMIT' });
  });

  it('keeps /mcp and health local', async () => {
    const hosted = { ...bindings, PUBLIC_ORIGIN: 'https://ruckus.example' };
    for (const [path, status] of [['/mcp', 401], ['/api/health', 404]] as const) {
      expect((await worker.fetch(new Request(origin + path), hosted)).status).toBe(status);
    }
  });
});

async function rpc(method: string, params: object, actor: string) {
  const response = await request('/mcp', { jsonrpc: '2.0', id: 1, method, params },
    { 'CF-Connecting-IP': actor, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' });
  expect(response.status).toBe(200);
  return (await response.json<{ result: Record<string, unknown> }>()).result;
}
const tool = async (name: string, args: object, actor: string) =>
  (await rpc('tools/call', { name, arguments: args }, actor)).structuredContent as Record<string, any>;

describe('agent tools', () => {
  it('lists a tool for every player and host action', async () => {
    const { tools } = await rpc('tools/list', {}, crypto.randomUUID()) as { tools: { name: string; inputSchema: { required?: string[] } }[] };
    expect(tools.map(item => [item.name, ...(item.inputSchema.required ?? [])].join(' '))).toMatchInlineSnapshot(`
      [
        "get_rules",
        "create_room",
        "join_room room name",
        "spectate room",
        "pair_display code",
        "get_state room token",
        "wait_for_change room token after",
        "check room token turn",
        "call room token turn",
        "raise room token turn by",
        "fold room token turn",
        "ready room token round",
        "start_game room token",
        "remove_seat room token seatId",
        "add_bot room token",
        "connect_tv room token screen",
        "create_tv_code room token",
        "export_game room token",
        "rematch room token",
        "set_settings room token",
      ]
    `);
  });

  it('labels agents, merges settings, explains errors and returns quiet waits', async () => {
    const actor = crypto.randomUUID();
    const { room, token } = await tool('create_room', { name: 'Ada' }, actor);
    const auth = { room, token };
    expect((await tool('get_rules', {}, actor)).rules.length).toBeGreaterThan(5);
    expect((await tool('set_settings', { ...auth, settings: { ante: 3 } }, actor)).view.settings).toEqual({ ...defaultSettings, ante: 3 });
    expect((await tool('set_settings', { ...auth, settings: { rounds: 4 } }, actor)).view.settings).toEqual({ ...defaultSettings, ante: 3, rounds: 4 });
    const failed = await rpc('tools/call', { name: 'start_game', arguments: auth }, actor);
    expect(failed).toMatchObject({ isError: true, structuredContent: { code: 'TOO_FEW_SEATS' } });
    expect(JSON.stringify(failed.content)).toContain('at least 2 players');
    const { view } = await tool('get_state', auth, actor);
    expect(view.seats).toMatchObject([{ name: 'Ada', kind: 'agent' }]);
    const waited = await tool('wait_for_change', { ...auth, after: view.revision, timeoutMs: 300 }, actor);
    expect(waited).toMatchObject({ timedOut: true, view: { revision: view.revision } });
    // A number that is too high waits as well, so a miscounting agent does not spin.
    expect(await tool('wait_for_change', { ...auth, after: view.revision + 5, timeoutMs: 100 }, actor)).toMatchObject({ timedOut: true });
  });
});
