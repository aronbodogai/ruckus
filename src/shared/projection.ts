import { optionsFor, potOf, rankingOf, type Match, type Options, type Player } from '../engine/game';
import type { Settings } from '../engine/settings';
import type { Access } from './protocol';

export type Seat = { id: string; name: string; kind: 'human' | 'agent' | 'bot' };
export type RoomModel = { code: string; seats: Seat[]; allowAgents: boolean; settings: Settings; match: Match | null; revision: number;
  /** Seats that have tapped Ready at the current reveal. */
  ready: string[] };

/**
 * The only path from stored cards to a viewer. Everyone sees all cards at the reveal. Before it, only a player still
 * in the game sees cards, and never their own.
 */
export function visibleCard(match: Match, player: Player, viewer: Player | undefined): number | null {
  if (isOpen(match)) return player.card;
  return viewer && viewer.outRound === null && viewer.id !== player.id ? player.card : null;
}

const isOpen = (match: Match) => match.phase === 'reveal' || match.phase === 'finished';

function publicPlayer(match: Match, player: Player, viewer: Player | undefined) {
  return {
    id: player.id, chips: player.chips, bet: player.bet, folded: player.folded, last: player.last,
    dealt: player.card !== null, card: visibleCard(match, player, viewer), out: player.outRound !== null, cameBack: player.cameBack,
    allIn: player.card !== null && !player.folded && player.chips === 0 && !isOpen(match),
  };
}

function publicMatch(match: Match, viewer: Player | undefined) {
  const { phase, round, stage, starter, actor, turn, deadline, topBet, chipUnit, result } = match;
  return {
    phase, round, stage, starter, actor, turn, deadline, topBet, chipUnit, result,
    pot: result ? result.pots.reduce((sum, pot) => sum + (pot.returned ? 0 : pot.amount), 0) : potOf(match),
    shared: match.shared.map((card, index) => index < match.opened ? card : null),
    players: match.players.map(player => publicPlayer(match, player, viewer)),
    ranking: phase === 'finished' ? rankingOf(match) : null,
  };
}

/** The seats whose Ready ends the reveal early: people and agents who played this round, or everyone once only bots are left. */
export function awaited({ match, seats }: Pick<RoomModel, 'match' | 'seats'>): string[] {
  if (match?.phase !== 'reveal') return [];
  const people = seats.filter(seat => seat.kind !== 'bot').map(seat => seat.id);
  const playing = people.filter(id => match.players.some(player => player.id === id && player.card !== null));
  return playing.length ? playing : people;
}

/** What a player may choose before their turn comes, or null if they have no turn left in this betting round. */
function optionsAhead(match: Match, player: Player): Options | null {
  const waiting = match.phase === 'deal' || match.phase === 'betting' && match.actor !== player.id && (!player.acted || player.bet < match.topBet);
  return waiting && player.card !== null && !player.folded && player.chips > 0 ? optionsFor(match, player.id) : null;
}

export function project(room: RoomModel, access: Access) {
  const { match } = room;
  const viewer = access.seatId === undefined ? undefined : match?.players.find(player => player.id === access.seatId);
  const options: Options | null = match && viewer && match.actor === viewer.id ? optionsFor(match, viewer.id) : null;
  return {
    code: room.code, role: access.role, host: access.host, revision: room.revision, allowAgents: room.allowAgents,
    seats: room.seats, settings: room.settings, seatId: access.seatId ?? null,
    match: match && publicMatch(match, viewer),
    /** Who has tapped Ready at the reveal, and whose Ready is needed to go on early. */
    ready: room.ready, awaited: awaited(room),
    /** Set only on your turn. */
    options,
    /** Set while your turn is still to come. The same options would hold if nobody bets before you. */
    ahead: match && viewer ? optionsAhead(match, viewer) : null,
  };
}

export type View = ReturnType<typeof project>;
export type MatchView = NonNullable<View['match']>;
export type PlayerView = MatchView['players'][number];
