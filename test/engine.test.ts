import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compareHands, deck, generator, handOf, shuffledDeck } from '../src/engine/cards';
import { applyEvent, optionsFor, potOf, potsFor, rankingOf, refuseMove, replayMatch, startMatch, type GameEvent, type Match, type Move, type Replay } from '../src/engine/game';
import { defaultSettings, limits, maxGameMs, fullSettings, type Settings } from '../src/engine/settings';
import { botDelay, botMove, botNames, winChance } from '../src/shared/bot';
import { project, visibleCard, type RoomModel } from '../src/shared/projection';

const seed = '00112233445566778899aabbccddeeff';
const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const settings = (changes: Partial<Settings> = {}) => fullSettings.parse({ ...defaultSettings, ...changes });
const chipsIn = (match: Match) => match.players.reduce((sum, player) => sum + player.chips, 0) +
  (match.phase === 'reveal' || match.phase === 'finished' ? 0 : potOf(match));

/** Starts a game with fixed cards, stacks and first seat, already in the first betting round. */
function table(cards: number[], changes: Partial<Settings> = {}, setup: { chips?: number[]; shared?: number[]; starter?: string } = {}) {
  const match = startMatch(names.slice(0, cards.length), settings(changes), seed, 0);
  match.starter = setup.starter ?? 'a';
  if (setup.shared) match.shared = setup.shared;
  cards.forEach((card, index) => {
    const player = match.players[index]!;
    player.card = card;
    const chips = setup.chips?.[index];
    if (chips !== undefined) {
      player.paid = Math.min(match.settings.ante, chips);
      player.chips = chips - player.paid;
    }
  });
  return applyEvent(match, { at: 3000, type: 'tick' });
}
const moves: Record<string, Move> = { check: { type: 'check' }, call: { type: 'call' }, fold: { type: 'fold' } };
function run(match: Match, ...list: (string | number)[]) {
  return list.reduce<Match>((state, item) => item === 'tick' ? applyEvent(state, { at: state.deadline!, type: 'tick' }) :
    applyEvent(state, { at: 4000, type: 'move', id: state.actor!, move: typeof item === 'number' ? { type: 'raise', by: item } : moves[item]! }), match);
}
const stacks = (match: Match) => match.players.map(player => player.chips);

describe('cards', () => {
  it('shuffles the same twenty cards from the same seed', () => {
    expect([...shuffledDeck(seed, 1)].sort((left, right) => left - right)).toEqual(deck);
    expect(shuffledDeck(seed, 1)).toEqual(shuffledDeck(seed, 1));
    expect(shuffledDeck(seed, 1)).not.toEqual(shuffledDeck(seed, 2));
    const random = generator(seed, 'spread');
    const counts = Array.from({ length: 10 }, () => 0);
    for (let draw = 0; draw < 20_000; draw++) counts[random(10)]!++;
    for (const count of counts) expect(Math.abs(count - 2000)).toBeLessThan(200);
  });

  it('ranks runs over pairs over high cards', () => {
    const beats = (left: number, right: number, shared: number[]) => compareHands(handOf(left, shared), handOf(right, shared));
    expect(beats(8, 5, [6, 7])).toBeGreaterThan(0);
    expect(beats(5, 7, [6, 7])).toBeGreaterThan(0);
    expect(beats(6, 7, [6, 7])).toBeLessThan(0);
    expect(beats(9, 8, [4, 4])).toBeGreaterThan(0);
    expect(beats(7, 10, [7, 2])).toBeGreaterThan(0);
    expect(handOf(1, [9, 10]).kind).toBe('high');
    expect(beats(5, 4, [9, 2])).toBeGreaterThan(0);
    expect(beats(3, 3, [9, 6])).toBe(0);
    expect(compareHands(handOf(9, []), handOf(8, []))).toBeGreaterThan(0);
    expect(compareHands({ kind: 'high', score: [0, 9] }, { kind: 'high', score: [0] })).toBeGreaterThan(0);
    expect(compareHands({ kind: 'high', score: [0] }, { kind: 'high', score: [0, 9] })).toBeLessThan(0);
  });
});

describe('betting', () => {
  it('goes round the table, lets a raise reopen it, and pays the highest card', () => {
    let match = table([3, 9, 5]);
    expect(match).toMatchObject({ phase: 'betting', actor: 'a', topBet: 0 });
    expect(refuseMove(match, 'b', { type: 'check' })).toBe('NOT_YOUR_TURN');
    expect(refuseMove(match, 'a', { type: 'call' })).toBe('NOTHING_TO_CALL');
    expect(() => run(match, 'call')).toThrow('NOTHING_TO_CALL');
    match = run(match, 'check', 4);
    expect(match).toMatchObject({ actor: 'c', topBet: 4 });
    expect(refuseMove(match, 'c', { type: 'check' })).toBe('CANNOT_CHECK');
    match = run(match, 2, 'call', 'call');
    expect(match).toMatchObject({ phase: 'reveal', actor: null });
    expect(stacks(match)).toEqual([23, 44, 23]);
    expect(match.result).toMatchObject({ won: [{ id: 'b', amount: 21 }], uncontested: false, penalties: [], busted: [] });
    expect(refuseMove(match, 'a', { type: 'check' })).toBe('WRONG_PHASE');
  });

  it('caps each raise by the smallest stack, a fixed amount or nothing', () => {
    const setup = { chips: [30, 12, 1] };
    const capped = table([1, 2, 3], {}, setup);
    expect(optionsFor(capped, 'a')).toEqual({ toCall: 0, canCheck: true, maxRaise: 11 });
    expect(refuseMove(capped, 'a', { type: 'raise', by: 12 })).toBe('RAISE_TOO_BIG');
    expect(optionsFor(table([1, 2, 3], { cap: 'fixed' }, setup), 'a').maxRaise).toBe(5);
    expect(optionsFor(table([1, 2, 3], { cap: 'none' }, setup), 'a').maxRaise).toBe(29);
    const raised = run(capped, 11);
    expect(optionsFor(raised, 'b')).toEqual({ toCall: 11, canCheck: false, maxRaise: 0 });
    expect(refuseMove(raised, 'b', { type: 'raise', by: 1 })).toBe('CANNOT_RAISE');
  });

  it('makes side pots and returns chips nobody matched', () => {
    expect(potsFor([{ id: 'a', paid: 5, folded: false }, { id: 'b', paid: 10, folded: false }, { id: 'c', paid: 10, folded: false }]))
      .toEqual([{ amount: 15, eligible: ['a', 'b', 'c'], payers: 3 }, { amount: 10, eligible: ['b', 'c'], payers: 2 }]);
    const match = run(table([9, 5, 7], { cap: 'none' }, { chips: [5, 30, 10] }), 4, 20, 'call');
    expect(match.phase).toBe('reveal');
    expect(match.result!.pots).toEqual([{ amount: 15, winners: ['a'], returned: false },
      { amount: 10, winners: ['c'], returned: false }, { amount: 15, winners: ['b'], returned: true }]);
    expect(match.result!.won).toEqual([{ id: 'a', amount: 15 }, { id: 'c', amount: 10 }]);
    expect(stacks(match)).toEqual([15, 20, 10]);
  });

  it('gives an uncalled raise back instead of counting it as winnings', () => {
    const match = run(table([9, 10, 7], { cap: 'none' }), 5, 'call', 10, 'fold', 'fold');
    expect(match.result).toMatchObject({ uncontested: true, won: [{ id: 'c', amount: 28 }],
      pots: [{ amount: 28, winners: ['c'], returned: false }, { amount: 10, winners: ['c'], returned: true }] });
    expect(stacks(match)).toEqual([24, 14, 52]);
    const view = project({ code: 'ABCDE', allowAgents: true, settings: match.settings, match, revision: 1, seats: [] }, { role: 'tv', host: false });
    expect(view.match!.pot).toBe(28);
  });

  it('goes straight to the reveal when nobody can bet, and offers no raise nobody can answer', () => {
    const match = table([1, 2], { ante: 10 }, { chips: [30, 4] });
    expect(match).toMatchObject({ phase: 'reveal' });
    expect(stacks(match)).toEqual([26, 8]);
    const facing = run(table([1, 2], { cap: 'none' }, { chips: [5, 30] }), 4);
    expect(optionsFor(facing, 'b')).toEqual({ toCall: 4, canCheck: false, maxRaise: 0 });
  });

  it('splits ties and gives the odd chip to the earliest seat', () => {
    const match = run(table([6, 6, 2], {}, { starter: 'b' }), 'check', 'check', 'check');
    expect(match.result!.won).toEqual([{ id: 'b', amount: 2 }, { id: 'a', amount: 1 }]);
    expect(stacks(match)).toEqual([30, 31, 29]);
  });

  it('charges a folded 10 only at the reveal, into the main pot', () => {
    let match = run(table([10, 4, 3]), 'fold');
    expect(stacks(match)).toEqual([29, 29, 29]);
    expect(match.result).toBeNull();
    match = run(match, 'check', 'check');
    expect(match.result).toMatchObject({ penalties: [{ id: 'a', amount: 10 }], won: [{ id: 'b', amount: 13 }] });
    expect(stacks(match)).toEqual([19, 42, 29]);
    const poor = run(table([10, 4], {}, { chips: [6, 30] }), 'fold');
    expect(poor.result).toMatchObject({ penalties: [{ id: 'a', amount: 5 }], uncontested: true, busted: ['a'] });
  });

  it('checks or folds when the timer runs out, also a 10', () => {
    const match = run(table([10, 4, 3]), 'tick', 5, 'call', 'tick');
    expect(match.players[0]!.last).toEqual({ type: 'fold', amount: 0, allIn: false, timedOut: true });
    expect(match.result!.penalties).toEqual([{ id: 'a', amount: 10 }]);
  });
});

describe('community cards', () => {
  it('opens two shared cards and bets again from the same seat', () => {
    let match = run(table([8, 6, 1], { mode: 'community' }, { shared: [6, 7], starter: 'b' }), 'check', 'fold', 'check');
    expect(match).toMatchObject({ phase: 'shared', sharedOpen: true });
    match = run(match, 'tick');
    expect(match).toMatchObject({ phase: 'betting', stage: 2, actor: 'b', topBet: 0 });
    match = run(match, 3, 'call');
    expect(match).toMatchObject({ phase: 'reveal', result: { won: [{ id: 'a', amount: 9 }] } });
    expect(match.result!.hands[0]).toMatchObject({ id: 'a', hand: { kind: 'run' } });
  });

  it('skips the second round when fewer than two players can bet, or only one is left', () => {
    let match = run(table([8, 6], { mode: 'community' }, { chips: [5, 5] }), 4, 'call');
    expect(match.phase).toBe('shared');
    expect(run(match, 'tick')).toMatchObject({ phase: 'reveal' });
    match = run(table([8, 6], { mode: 'community' }), 'fold');
    expect(match).toMatchObject({ phase: 'reveal', sharedOpen: true, result: { uncontested: true } });
  });
});

describe('rounds and ranking', () => {
  it('moves the first turn to the next seat and gives a comeback stack per bust', () => {
    let match = run(table([1, 9, 5], {}, { chips: [5, 5, 30], starter: 'c' }), 4, 'call', 'call');
    expect(match.result!.busted).toEqual(['a']);
    match = run(match, 'tick');
    expect(match).toMatchObject({ phase: 'deal', round: 2, starter: 'a' });
    expect(match.players[0]).toMatchObject({ chips: 9, paid: 1, cameBack: true, outRound: null });
    expect(match.players[1]!.cameBack).toBe(false);
  });

  it('keeps a busted player out without a comeback stack and ends when one player is left', () => {
    let match = run(table([1, 9, 5], { comeback: 0 }, { chips: [5, 5, 30], starter: 'c' }), 4, 'call', 'call', 'tick');
    expect(match).toMatchObject({ round: 2, starter: 'b' });
    expect(match.players[0]).toMatchObject({ outRound: 1, card: null });
    match = run(run(table([1, 9], { comeback: 0 }, { chips: [5, 5] }), 4, 'call'), 'tick');
    expect(match).toMatchObject({ phase: 'finished', deadline: null });
    expect(applyEvent(match, { at: 9e9, type: 'tick' })).toEqual(match);
  });

  it('shares places for equal chips and orders Elimination by how long players lasted', () => {
    const match = startMatch(names.slice(0, 5), settings({ end: 'elimination' }), seed, 0);
    match.players.forEach((player, index) => {
      player.chips = [0, 90, 0, 0, 0][index]!;
      player.outRound = [2, null, 5, 5, 1][index]!;
    });
    expect(rankingOf(match).map(row => [row.id, row.place])).toEqual([['b', 1], ['c', 2], ['d', 2], ['a', 4], ['e', 5]]);
    match.settings = settings({ comeback: 0 });
    expect(rankingOf(match).map(row => row.place)).toEqual([1, 2, 2, 2, 2]);
  });

  it('stops after four hours', () => {
    const match = run(table([1, 2], { end: 'elimination' }), 'check', 'check');
    expect(applyEvent(match, { at: maxGameMs, type: 'tick' }).phase).toBe('finished');
    expect(applyEvent(match, { at: 20_000, type: 'tick' }).phase).toBe('deal');
  });
});

/** Plays a whole game with random legal moves and random settings. */
function simulate(index: number, mode: Settings['mode']) {
  const random = generator('simulation', mode + index);
  const pick = (key: keyof typeof limits) => limits[key].min + random(limits[key].max - limits[key].min + 1);
  const chosen = settings({ mode, end: random(2) ? 'rounds' : 'elimination', cap: (['stack', 'fixed', 'none'] as const)[random(3)],
    rounds: 1 + random(12), startingChips: pick('startingChips'), ante: pick('ante'), capChips: pick('capChips'), comeback: pick('comeback') });
  const ids = names.slice(0, 2 + random(7));
  const events: GameEvent[] = [];
  const gameSeed = index.toString(16).padStart(32, '0');
  let match = startMatch(ids, chosen, gameSeed, 0);
  let total = ids.length * chosen.startingChips;
  let now = 0;
  while (match.phase !== 'finished' && match.round < 400) {
    const { round } = match;
    let event: GameEvent;
    if (match.phase === 'betting' && random(12)) {
      const options = optionsFor(match, match.actor!);
      const roll = random(10);
      const move: Move = roll < 4 && options.maxRaise ? { type: 'raise', by: 1 + random(options.maxRaise) } :
        roll === 9 ? { type: 'fold' } : { type: options.canCheck ? 'check' : 'call' };
      event = { at: now += 1000, type: 'move', id: match.actor!, move };
    } else {
      event = { at: now = match.deadline!, type: 'tick' };
    }
    events.push(event);
    match = applyEvent(match, event);
    if (match.round > round) total += match.players.filter(player => player.cameBack).length * chosen.comeback;
    if (chipsIn(match) !== total) throw new Error('chips do not balance in game ' + index);
    if (match.players.some(player => player.chips < 0 || !Number.isInteger(player.chips))) throw new Error('bad stack in game ' + index);
  }
  return { match, events, ids, chosen, gameSeed };
}

describe('simulated games', () => {
  it.each(['classic', 'community'] as const)('balance in 1,000 %s games', mode => {
    let unfinished = 0;
    for (let index = 0; index < 1000; index++) {
      const { match } = simulate(index, mode);
      if (match.phase === 'finished') continue;
      // Elimination has no round limit, so a few games with large stacks outlast the simulation.
      expect(match.settings.end).toBe('elimination');
      unfinished++;
    }
    expect(unfinished).toBeLessThan(50);
  }, 60_000);

  it('replay exactly and keep their fingerprint', () => {
    const prints = [1, 2, 3].map(index => {
      const { match, events, ids, chosen, gameSeed } = simulate(index, index % 2 ? 'classic' : 'community');
      const replay: Replay = { version: 1, seats: ids.map(id => ({ id, name: id })), settings: chosen, seed: gameSeed, startedAt: 0, events, ranking: rankingOf(match) };
      expect(JSON.stringify(replayMatch(JSON.parse(JSON.stringify(replay))))).toBe(JSON.stringify(match));
      return JSON.stringify([match.round, match.starter, match.players.map(player => [player.chips, player.card])]);
    });
    expect(prints).toMatchInlineSnapshot(`
      [
        "[7,"a",[[0,6],[0,7],[1140,3],[0,6],[0,3],[228,8]]]",
        "[3,"f",[[780,5],[0,2],[0,8],[0,null],[0,9],[0,7]]]",
        "[88,"c",[[0,null],[0,1],[429,8]]]",
      ]
    `);
  });
});

describe('bots', () => {
  const viewOf = (match: Match, seatId = match.actor!) => project({ code: 'ABCDE', allowAgents: true, settings: match.settings, match, revision: 1, seats: [] },
    { role: 'player', host: false, seatId });

  function botGame(gameSeed: string, seats: number, changes: Partial<Settings>) {
    let match = startMatch(names.slice(0, seats), settings(changes), gameSeed, 0);
    const total = chipsIn(match);
    const seen: Record<string, number> = {};
    let slowest = 0;
    while (match.phase !== 'finished') {
      if (match.phase !== 'betting') { match = applyEvent(match, { at: match.deadline!, type: 'tick' }); continue; }
      const start = performance.now();
      const move = botMove(viewOf(match), gameSeed);
      slowest = Math.max(slowest, performance.now() - start);
      seen[move.type] = (seen[move.type] ?? 0) + 1;
      expect(refuseMove(match, match.actor!, move)).toBeNull();
      match = applyEvent(match, { at: match.deadline! - 1000 * match.settings.turnSeconds + botDelay(gameSeed, match.turn, match.settings.turnSeconds), type: 'move', id: match.actor!, move });
      if (changes.comeback === 0 || changes.end === 'elimination') expect(chipsIn(match)).toBe(total);
    }
    return { match, seen, slowest };
  }

  it('never use their own card', () => {
    for (const mode of ['classic', 'community'] as const) {
      const moves = [1, 5, 10].map(card => botMove(viewOf(table([card, 4, 7], { mode }, { shared: mode === 'community' ? [2, 9] : [] })), seed));
      expect(moves[1]).toEqual(moves[0]);
      expect(moves[2]).toEqual(moves[0]);
    }
  });

  it('judge their chance from the cards they cannot see', () => {
    // Against one 1, only the other 1 ties: 18 wins and half a win in 19 cards.
    expect(winChance(viewOf(table([5, 1])).match!, 'a')).toBeCloseTo(18.5 / 19);
    expect(winChance(viewOf(table([5, 10])).match!, 'a')).toBeCloseTo(0.5 / 19);
    const open = run(table([1, 8], { mode: 'community' }, { shared: [6, 7] }), 'check', 'check', 'tick');
    // The rival has 6-7-8. Only a tie with the other 8 is left.
    expect(winChance(viewOf(open).match!, 'a')).toBeCloseTo(0.5 / 17);
  });

  it('fold bad odds, call good ones, and answer within the turn', () => {
    const facing = (cards: number[]) => Array.from({ length: 60 }, (_, index) =>
      botMove(viewOf(run(table(cards, { cap: 'none' }, { starter: 'b' }), 20)), 'try' + index).type);
    expect(facing([5, 10]).filter(type => type === 'fold').length).toBeGreaterThan(45);
    expect(facing([5, 1])).not.toContain('fold');
    for (const turnSeconds of [1, 10, 60]) {
      for (let turn = 1; turn < 50; turn++) expect(botDelay(seed, turn, turnSeconds)).toBeLessThanOrEqual(Math.min(3000, turnSeconds * 500));
    }
    expect(new Set(botNames).size).toBe(8);
  });

  it('do not reopen a big pot with a tiny raise', () => {
    const last = run(table([5, 1, 1], { cap: 'stack' }, { starter: 'b', chips: [60, 60, 22] }), 20, 'call');
    // Everyone has paid 21 or 22 chips, and the smallest stack left allows only a small raise.
    const { options, match } = viewOf(last);
    expect(options!.maxRaise * 8).toBeLessThan(match!.pot);
    for (let index = 0; index < 60; index++) expect(botMove(viewOf(last), 'tiny' + index).type).not.toBe('raise');
  });

  it.each([['classic', 'rounds'], ['community', 'rounds'], ['classic', 'elimination'], ['community', 'elimination']] as const)(
    'finish full tables in %s, %s', (mode, end) => {
      const lengths: number[] = [];
      const seen: Record<string, number> = {};
      let slowest = 0;
      for (let game = 0; game < 6; game++) {
        const played = botGame('bots' + game, game % 2 ? 8 : 3, { mode, end });
        lengths.push(played.match.round);
        slowest = Math.max(slowest, played.slowest);
        for (const [type, count] of Object.entries(played.seen)) seen[type] = (seen[type] ?? 0) + count;
      }
      if (process.env.BOT_REPORT) console.log(mode, end, lengths, seen, slowest.toFixed(1) + ' ms');
      expect(Object.keys(seen).sort()).toEqual(['call', 'check', 'fold', 'raise']);
      expect(Math.max(...lengths)).toBeLessThan(150);
      expect(slowest).toBeLessThan(100);
    });
});

describe('playtests', () => {
  const folder = new URL('../playtests/', import.meta.url);
  it.each(readdirSync(folder).filter(name => name.endsWith('.replay.json')))('replays %s to the same ranking', name => {
    const replay = JSON.parse(readFileSync(new URL(name, folder), 'utf8')) as Replay;
    expect(rankingOf(replayMatch(replay))).toEqual(replay.ranking);
  });
});

describe('projection', () => {
  const model = (match: Match | null): RoomModel => ({ code: 'ABCDE', allowAgents: true, settings: defaultSettings, match, revision: 1,
    seats: names.slice(0, 3).map(id => ({ id, name: id, kind: 'human' as const })) });

  it('hides your own card, and every card from people who are not in the game', () => {
    const match = run(table([10, 4, 3], { mode: 'community' }), 'fold');
    const cards = (view: ReturnType<typeof project>) => view.match!.players.map(player => player.card);
    const player = project(model(match), { role: 'player', host: true, seatId: 'a' });
    expect(cards(player)).toEqual([null, 4, 3]);
    expect(player.options).toBeNull();
    expect(project(model(match), { role: 'player', host: false, seatId: 'b' }).options).toMatchObject({ canCheck: true });
    for (const role of ['tv', 'spectator', 'host'] as const) {
      const view = project(model(match), { role, host: role === 'host' });
      expect(cards(view)).toEqual([null, null, null]);
      expect(view.match!.shared).toEqual([null, null]);
      expect(JSON.stringify(view)).not.toMatch(/seed|penalt/);
    }
    const opened = run(table([5, 4, 3], { mode: 'community' }, { shared: [6, 7] }), 'check', 'check', 'check');
    const shared = project(model(opened), { role: 'tv', host: false });
    expect(shared.match!.shared).toEqual([6, 7]);
    expect(cards(shared)).toEqual([null, null, null]);
    match.players[2]!.outRound = 1;
    expect(visibleCard(match, match.players[0]!, match.players[2])).toBeNull();
  });

  it('shows everything at the reveal and the ranking at the end', () => {
    let match = run(table([10, 4, 3], { rounds: 1 }), 'check', 'check', 'check');
    const view = () => project(model(match), { role: 'tv', host: false }).match!;
    expect(view().players.map(player => player.card)).toEqual([10, 4, 3]);
    expect(view().ranking).toBeNull();
    match = run(match, 'tick');
    expect(view()).toMatchObject({ phase: 'finished', ranking: [{ id: 'a', place: 1 }, { place: 2 }, { place: 2 }] });
    expect(view().players[0]!.allIn).toBe(false);
    expect(project(model(null), { role: 'player', host: false, seatId: 'a' }).match).toBeNull();
    const allIn = run(table([1, 2, 3], {}, { chips: [5, 5, 30] }), 4);
    expect(project(model(allIn), { role: 'tv', host: false }).match!.players[0]!.allIn).toBe(true);
  });
});
