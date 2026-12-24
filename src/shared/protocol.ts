import { z } from 'zod';
import type { Replay } from '../engine/game';
import { fullSettings } from '../engine/settings';
import type { View } from './projection';

export const displayName = z.string().trim().min(1).max(16).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const roomCode = z.string().trim().toUpperCase().regex(/^[A-HJ-NP-Z2-9]{5}$/);
export const token = z.string().regex(/^[0-9a-f]{32}$/);
export const pairCode = z.string().trim().regex(/^[0-9]{6}$/);
/** Names the TV that shows it as a QR code. The server makes a new one for every connection. */
export const screenId = z.string().regex(/^[0-9a-f]{32}$/);
export const seq = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const revision = z.number().int().nonnegative();
const turn = z.number().int().positive();
const by = z.number().int().min(1).max(2000);

export const createInput = z.object({ name: displayName.optional(), allowAgents: z.boolean().default(true) }).strict();
export const joinInput = z.object({ room: roomCode, name: displayName }).strict();
export const watchInput = z.object({ room: roomCode }).strict();
export const pairInput = z.object({ code: pairCode }).strict();
export const credentials = z.object({ room: roomCode, token }).strict();
export type Credentials = z.infer<typeof credentials>;
/** A host without a seat, a spectator and the TV all get the public view. */
export type Role = 'player' | 'host' | 'spectator' | 'tv';
export type Access = { role: Role; host: boolean; seatId?: string };
export type Admission = Credentials & { role: Role; seatId?: string };

export const actions = {
  check: z.object({ turn }).strict(),
  call: z.object({ turn }).strict(),
  raise: z.object({ turn, by }).strict(),
  fold: z.object({ turn }).strict(),
  ready: z.object({ round: z.number().int().positive() }).strict(),
  start: z.object({}).strict(),
  settings: z.object({ settings: fullSettings, allowAgents: z.boolean() }).strict(),
  remove_seat: z.object({ seatId: z.uuid() }).strict(),
  add_bot: z.object({}).strict(),
  pair_tv: z.object({}).strict(),
  link_tv: z.object({ screen: screenId }).strict(),
  rematch: z.object({}).strict(),
  export_game: z.object({}).strict(),
};
export const action = z.discriminatedUnion('type', [
  actions.check.extend({ type: z.literal('check'), seq }),
  actions.call.extend({ type: z.literal('call'), seq }),
  actions.raise.extend({ type: z.literal('raise'), seq }),
  actions.fold.extend({ type: z.literal('fold'), seq }),
  actions.ready.extend({ type: z.literal('ready'), seq }),
  actions.start.extend({ type: z.literal('start'), seq }),
  actions.settings.extend({ type: z.literal('settings'), seq }),
  actions.remove_seat.extend({ type: z.literal('remove_seat'), seq }),
  actions.add_bot.extend({ type: z.literal('add_bot'), seq }),
  actions.pair_tv.extend({ type: z.literal('pair_tv'), seq }),
  actions.link_tv.extend({ type: z.literal('link_tv'), seq }),
  actions.rematch.extend({ type: z.literal('rematch'), seq }),
  actions.export_game.extend({ type: z.literal('export_game'), seq }),
]);
export type Action = z.infer<typeof action>;
export const clientMessage = z.union([z.object({ type: z.literal('auth'), token }).strict(), action]);

export const errorCodes = ['BAD_INPUT', 'INVALID_NAME', 'ROOM_MISSING', 'ROOM_FULL', 'ROOM_LOCKED', 'DUPLICATE_NAME',
  'UNAUTHORIZED', 'AGENTS_DISABLED', 'WRONG_PHASE', 'NOT_YOUR_TURN', 'STALE_TURN', 'CANNOT_CHECK', 'NOTHING_TO_CALL',
  'CANNOT_RAISE', 'RAISE_TOO_BIG', 'TOO_FEW_SEATS', 'SEAT_MISSING', 'PAIR_EXPIRED', 'SPECTATORS_FULL', 'RATE_LIMIT',
  'ROOM_LIMIT', 'ROOM_CLOSED', 'ALREADY_APPLIED', 'NOT_FINISHED', 'CONNECTION_LOST', 'INTERNAL'] as const;
export type ErrorCode = typeof errorCodes[number];
export type Failure = { type: 'error'; code: ErrorCode; seq?: number; params?: Record<string, number | string> };
export type Ack = { type: 'ack'; seq: number; view: View; serverTime: number;
  pair?: { code: string; expires: number }; replay?: Replay };
export type Snapshot = { type: 'view'; view: View; serverTime: number };
/** What a TV hears while it waits for a phone to scan it. */
export type ScreenMessage = { type: 'screen'; id: string } | { type: 'paired'; admission: Admission };
export type ServerMessage = Failure | Ack | Snapshot;
