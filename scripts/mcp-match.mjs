// Plays one complete game through a running server's /mcp endpoint with scripted players, using only the public tools.
//   node scripts/mcp-match.mjs [seats] [classic|community] [http://localhost:5173/mcp]
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const [seats = '4', mode = 'classic', url = 'http://localhost:5173/mcp'] = process.argv.slice(2);
const client = new Client({ name: 'ruckus-match', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(url)));
const latencies = [];
async function call(name, args = {}) {
  for (;;) {
    const started = performance.now();
    try {
      const { structuredContent } = await client.callTool({ name, arguments: args });
      if (name !== 'wait_for_change') latencies.push(performance.now() - started);
      return structuredContent;
    } catch (error) {
      // All local agents share one limit of 20 calls a second.
      if (!String(error.message).includes('RATE_LIMIT')) throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  }
}
const names = ['Ada', 'Béla', 'Csilla', 'Dani', 'Emma', 'Feri', 'Gréta', 'Hugó'].slice(0, Number(seats));
const host = await call('create_room', { name: names[0] });
assert.ok(host.token, JSON.stringify(host));
const auth = [{ room: host.room, token: host.token }];
for (const name of names.slice(1)) auth.push({ room: host.room, token: (await call('join_room', { room: host.room, name })).token });
const watcher = await call('spectate', { room: host.room });
await call('set_settings', { ...auth[0], settings: { mode, rounds: 3 } });
const started = Date.now();
assert.equal((await call('start_game', auth[0])).view.match.round, 1);

async function play(credentials, seatIndex) {
  let { view } = await call('get_state', credentials);
  while (view.match.phase !== 'finished') {
    const { match, options, seatId } = view;
    if (!['reveal', 'finished'].includes(match.phase)) {
      const hidden = match.players.filter(player => player.dealt && (!seatId || player.id === seatId));
      assert.ok(hidden.every(player => player.card === null), 'card leaked');
    }
    if (options) {
      const best = Math.max(...match.players.filter(player => !player.folded && player.card).map(player => player.card));
      const bold = best < 7 && options.maxRaise > 0 && match.topBet < 6;
      const tool = bold ? 'raise' : options.canCheck ? 'check' : best > 8 && seatIndex % 2 ? 'fold' : 'call';
      const ack = await call(tool, { ...credentials, turn: match.turn, ...(bold ? { by: Math.min(2, options.maxRaise) } : {}) });
      assert.equal(ack.type, 'ack', JSON.stringify(ack));
      view = ack.view;
    } else {
      ({ view } = await call('wait_for_change', { ...credentials, after: view.revision }));
    }
  }
  return view;
}
const views = await Promise.all([...auth, { room: watcher.room, token: watcher.token }].map(play));
const { replay } = await call('export_game', auth[0]);
for (const view of views) assert.deepEqual(view.match.ranking, replay.ranking);
assert.ok(replay.events.filter(event => event.type === 'move').length >= 3);
const sorted = latencies.sort((left, right) => left - right);
console.log(JSON.stringify({ room: host.room, mode, seconds: Math.round((Date.now() - started) / 1000), events: replay.events.length,
  ranking: replay.ranking.map(row => replay.seats.find(seat => seat.id === row.id).name + ' ' + row.chips), calls: sorted.length,
  p95ms: Math.round(sorted[Math.floor(sorted.length * 0.95)]) }));
await client.close();
