import { compareHands, costsToFold, deck, frenchDeck, generator, handOf, shuffledDeck, type Hand } from './cards';
import { dealMs, foldPenalty, maxGameMs, openByStage, revealMs, sharedMs, type Settings } from './settings';

/**
 * The whole game as one reducer: startMatch() followed by applyEvent() for each logged event.
 * Time and the seed are inputs, so the same start and events always give the same match.
 */
export type Phase = 'deal' | 'betting' | 'shared' | 'reveal' | 'finished';
export type Move = { type: 'check' } | { type: 'call' } | { type: 'raise'; by: number } | { type: 'fold' };
export type LastMove = { type: Move['type']; amount: number; allIn: boolean; timedOut: boolean };
export type Player = {
  id: string;
  chips: number;
  /** Null when the player was not dealt into this round. */
  card: number | null;
  /** Chips put in during this betting round. */
  bet: number;
  /** Chips put in during the whole round, with the ante. */
  paid: number;
  folded: boolean;
  acted: boolean;
  last: LastMove | null;
  /** The round in which the player went out for good, or null. */
  outRound: number | null;
  /** True for the round in which the player received a comeback stack. */
  cameBack: boolean;
};
export type Pot = { amount: number; winners: string[]; returned: boolean };
export type RoundResult = {
  pots: Pot[];
  penalties: { id: string; amount: number }[];
  /** Chips each winner takes, without their own unmatched chips. */
  won: { id: string; amount: number }[];
  hands: { id: string; hand: Hand }[];
  /** True when everyone else folded. */
  uncontested: boolean;
  /** Players with no chips after the payout. */
  busted: string[];
};
export type Ranking = { id: string; chips: number; place: number };
export type Match = {
  seed: string;
  settings: Settings;
  startedAt: number;
  phase: Phase;
  round: number;
  /** Betting round within the round: 1, or up to 4 in Community cards mode. */
  stage: number;
  starter: string;
  actor: string | null;
  /** Counts turns, so a late tap can never act on a newer turn. */
  turn: number;
  deadline: number | null;
  topBet: number;
  shared: number[];
  /** How many of the shared cards lie face up. */
  opened: number;
  /** How many chips one drawn chip stands for. Fixed for a round. */
  chipUnit: number;
  players: Player[];
  result: RoundResult | null;
};
export type GameEvent = { at: number } & ({ type: 'tick' } | { type: 'move'; id: string; move: Move });
export type MoveError = 'WRONG_PHASE' | 'NOT_YOUR_TURN' | 'CANNOT_CHECK' | 'NOTHING_TO_CALL' | 'CANNOT_RAISE' | 'RAISE_TOO_BIG';
export type Options = { toCall: number; canCheck: boolean; maxRaise: number };

const inRound = (player: Player) => player.card !== null && !player.folded;
const canAct = (player: Player) => inRound(player) && player.chips > 0;
const find = (match: Match, id: string) => match.players.find(player => player.id === id)!;

/** Seats from the given seat on, in table order. */
function from(match: Match, id: string): Player[] {
  const index = match.players.findIndex(player => player.id === id);
  return [...match.players.slice(index), ...match.players.slice(0, index)];
}

export function potOf(match: Match): number {
  return match.players.reduce((sum, player) => sum + player.paid, 0);
}

/** What a player may do on their turn. */
export function optionsFor(match: Match, id: string): Options {
  const player = find(match, id);
  const owed = match.topBet - player.bet;
  const toCall = Math.min(owed, player.chips);
  // A raise needs somebody left who can answer it.
  const answerable = match.players.some(other => other.id !== id && canAct(other));
  const cap = match.settings.cap === 'none' ? Infinity : match.settings.cap === 'fixed' ? match.settings.capChips :
    Math.min(...match.players.filter(canAct).map(other => other.chips));
  return { toCall, canCheck: owed === 0, maxRaise: answerable ? Math.max(0, Math.min(player.chips - owed, cap)) : 0 };
}

export function refuseMove(match: Match, id: string, move: Move): MoveError | null {
  if (match.phase !== 'betting') return 'WRONG_PHASE';
  if (match.actor !== id) return 'NOT_YOUR_TURN';
  const options = optionsFor(match, id);
  if (move.type === 'check' && !options.canCheck) return 'CANNOT_CHECK';
  if (move.type === 'call' && options.canCheck) return 'NOTHING_TO_CALL';
  if (move.type === 'raise') {
    if (options.maxRaise < 1) return 'CANNOT_RAISE';
    if (move.by > options.maxRaise) return 'RAISE_TOO_BIG';
  }
  return null;
}

export function startMatch(ids: string[], settings: Settings, seed: string, now: number): Match {
  const match: Match = {
    seed, settings, startedAt: now, phase: 'deal', round: 0, stage: 1, actor: null, turn: 0, deadline: null, topBet: 0,
    shared: [], opened: 0, chipUnit: 1, result: null,
    starter: ids[generator(seed, 'first')(ids.length)]!,
    players: ids.map(id => ({ id, chips: settings.startingChips, card: null, bet: 0, paid: 0, folded: false, acted: false,
      last: null, outRound: null, cameBack: false })),
  };
  deal(match, now);
  return match;
}

export function applyEvent(current: Match, event: GameEvent): Match {
  const match = structuredClone(current);
  if (event.type === 'move') {
    const refused = refuseMove(match, event.id, event.move);
    if (refused) throw new Error(refused);
    play(match, event.move, false, event.at);
  } else {
    tick(match, event.at);
  }
  return match;
}

/** Runs when the current deadline has passed. */
function tick(match: Match, now: number) {
  switch (match.phase) {
    case 'deal':
      openBetting(match, now);
      break;
    case 'betting':
      play(match, optionsFor(match, match.actor!).canCheck ? { type: 'check' } : { type: 'fold' }, true, now);
      break;
    case 'shared':
      match.stage++;
      match.topBet = 0;
      for (const player of match.players) Object.assign(player, { bet: 0, acted: false, last: player.folded ? player.last : null });
      openBetting(match, now);
      break;
    case 'reveal':
      if (isOver(match, now)) Object.assign(match, { phase: 'finished', deadline: null });
      else {
        const order = from(match, match.starter);
        match.starter = [...order.slice(1), order[0]!].find(player => player.outRound === null)!.id;
        deal(match, now);
      }
      break;
    case 'finished':
      break;
  }
}

function isOver(match: Match, now: number) {
  const { settings, players } = match;
  return players.filter(player => player.outRound === null).length < 2 ||
    settings.end === 'rounds' && match.round >= settings.rounds || now - match.startedAt >= maxGameMs;
}

function deal(match: Match, now: number) {
  const community = match.settings.mode === 'community';
  const cards = shuffledDeck(match.seed, ++match.round, community ? frenchDeck : deck);
  Object.assign(match, { phase: 'deal', stage: 1, actor: null, topBet: 0, opened: 0, result: null, deadline: now + dealMs });
  for (const player of match.players) {
    const playing = player.outRound === null;
    player.cameBack = playing && player.chips === 0;
    if (player.cameBack) player.chips = match.settings.comeback;
    const ante = playing ? Math.min(match.settings.ante, player.chips) : 0;
    Object.assign(player, { card: playing ? cards.pop()! : null, chips: player.chips - ante, paid: ante, bet: 0,
      folded: false, acted: false, last: null });
  }
  match.shared = community ? cards.splice(-5) : [];
  match.chipUnit = Math.ceil((potOf(match) + match.players.reduce((sum, player) => sum + player.chips, 0)) / 60);
}

function openBetting(match: Match, now: number) {
  match.phase = 'betting';
  pass(match, match.starter, now);
}

/** Gives the turn to the first seat from the given one that still has to act, or ends the betting round. */
function pass(match: Match, first: string, now: number) {
  const contested = match.players.filter(canAct).length > 1;
  const next = match.players.filter(inRound).length < 2 ? undefined : from(match, first).find(player =>
    canAct(player) && (player.bet < match.topBet || contested && !player.acted));
  if (next) {
    match.actor = next.id;
    match.turn++;
    match.deadline = now + match.settings.turnSeconds * 1000;
    return;
  }
  match.actor = null;
  if (match.opened < match.shared.length && match.players.filter(inRound).length > 1) {
    Object.assign(match, { phase: 'shared', opened: openByStage[match.stage], deadline: now + sharedMs });
  } else {
    settle(match, now);
  }
}

function play(match: Match, move: Move, timedOut: boolean, now: number) {
  const player = find(match, match.actor!);
  const { toCall } = optionsFor(match, player.id);
  const cost = move.type === 'call' ? toCall : move.type === 'raise' ? toCall + move.by : 0;
  player.chips -= cost;
  player.bet += cost;
  player.paid += cost;
  player.acted = true;
  player.folded = move.type === 'fold';
  player.last = { type: move.type, amount: move.type === 'raise' ? move.by : cost, allIn: cost > 0 && player.chips === 0, timedOut };
  match.topBet = Math.max(match.topBet, player.bet);
  const order = from(match, player.id);
  pass(match, order[1]!.id, now);
}

/** Splits the chips into a main pot and side pots by how much each player still in has put in. */
export function potsFor(players: Pick<Player, 'id' | 'paid' | 'folded'>[]): { amount: number; eligible: string[]; payers: number }[] {
  // What the highest bettor paid above everyone else, also above those who folded, was never matched and stands apart.
  const matched = players.map(player => player.paid).sort((left, right) => right - left)[1]!;
  const levels = [...new Set([...players.filter(player => !player.folded).map(player => player.paid), matched])]
    .filter(level => players.some(player => !player.folded && player.paid >= level)).sort((left, right) => left - right);
  let below = 0;
  return levels.map((level, index) => {
    const top = index === levels.length - 1 ? Infinity : level;
    const shares = players.map(player => Math.max(0, Math.min(player.paid, top) - below));
    const pot = { amount: shares.reduce((sum, share) => sum + share, 0), payers: shares.filter(share => share > 0).length,
      eligible: players.filter(player => !player.folded && player.paid >= level).map(player => player.id) };
    below = level;
    return pot;
  });
}

function settle(match: Match, now: number) {
  const dealt = match.players.filter(player => player.card !== null);
  const contenders = dealt.filter(inRound);
  const penalties: RoundResult['penalties'] = [];
  for (const player of dealt) {
    if (!player.folded || !costsToFold(player.card!)) continue;
    const amount = Math.min(foldPenalty, player.chips);
    player.chips -= amount;
    penalties.push({ id: player.id, amount });
  }
  const hands = new Map(contenders.map(player => [player.id, handOf(player.card!, match.shared)]));
  const seating = from(match, match.starter).map(player => player.id);
  const won = new Map<string, number>();
  const pots = potsFor(dealt).map((pot, index): Pot => {
    const amount = pot.amount + (index === 0 ? penalties.reduce((sum, penalty) => sum + penalty.amount, 0) : 0);
    const best = pot.eligible.reduce((left, right) => compareHands(hands.get(right)!, hands.get(left)!) > 0 ? right : left);
    const winners = seating.filter(id => pot.eligible.includes(id) && compareHands(hands.get(id)!, hands.get(best)!) === 0);
    const returned = index > 0 && pot.payers === 1;
    winners.forEach((id, place) => {
      const share = Math.floor(amount / winners.length) + (place < amount % winners.length ? 1 : 0);
      find(match, id).chips += share;
      if (!returned) won.set(id, (won.get(id) ?? 0) + share);
    });
    return { amount, winners, returned };
  });
  const comesBack = match.settings.end === 'rounds' && match.settings.comeback > 0;
  const busted = dealt.filter(player => player.chips === 0);
  if (!comesBack) for (const player of busted) player.outRound = match.round;
  match.result = {
    pots, penalties, uncontested: contenders.length === 1, busted: busted.map(player => player.id),
    won: [...won].map(([id, amount]) => ({ id, amount })).sort((left, right) => right.amount - left.amount),
    hands: contenders.map(player => ({ id: player.id, hand: hands.get(player.id)! })),
  };
  Object.assign(match, { phase: 'reveal', actor: null, opened: match.shared.length, deadline: now + revealMs });
}

/** Most chips first. In Elimination, players who are out rank by how long they lasted. Level players share a place. */
export function rankingOf(match: Match): Ranking[] {
  const lasted = (player: Player) => match.settings.end === 'elimination' ? player.outRound ?? Infinity : 0;
  const compare = (left: Player, right: Player) => right.chips - left.chips ||
    (lasted(left) === lasted(right) ? 0 : lasted(right) > lasted(left) ? 1 : -1);
  const sorted = [...match.players].sort(compare);
  return sorted.map(player => ({ id: player.id, chips: player.chips, place: sorted.findIndex(other => compare(other, player) === 0) + 1 }));
}

/** Version 2 since Community cards is played with a French deck. Classic games are the same in both. */
export type Replay = { version: 1 | 2; seats: { id: string; name: string }[]; settings: Settings; seed: string; startedAt: number;
  events: GameEvent[]; ranking: Ranking[] };

export function replayMatch(replay: Replay): Match {
  return replay.events.reduce(applyEvent, startMatch(replay.seats.map(seat => seat.id), replay.settings, replay.seed, replay.startedAt));
}
