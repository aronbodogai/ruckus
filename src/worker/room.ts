import { DurableObject } from 'cloudflare:workers';
import { applyEvent, optionsFor, rankingOf, refuseMove, startMatch, type GameEvent, type Move, type Replay } from '../engine/game';
import { defaultSettings, maxSeats, minSeats, type Settings } from '../engine/settings';
import { botDelay, botMove, botNames } from '../shared/bot';
import { awaited, project, type RoomModel, type Seat } from '../shared/projection';
import { clientMessage, type Access, type Ack, type Action, type Admission, type ErrorCode, type Failure, type Role,
  type Snapshot } from '../shared/protocol';
import { failure, hash, issueToken, lobbyIdleMs, pairMs, resultIdleMs, secureNumber } from './security';
import type { Env } from './env';

const maxSpectators = 8;
type StoredRoom = RoomModel & { expires: number; ownerKey: string; access: Record<string, Access>; sequences: Record<string, number> };
type Attachment = { key?: string; hits: number[] };
type Result = Admission | Failure;
/** Names that look the same count as the same. */
const plain = (value: string) => value.normalize('NFKC').toLowerCase();

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS snapshot (id INTEGER PRIMARY KEY CHECK(id = 1), value TEXT)');
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, value TEXT)');
  }

  private read(): StoredRoom | null {
    const row = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM snapshot WHERE id = 1').toArray()[0];
    if (!row) return null;
    const room = JSON.parse(row.value) as StoredRoom;
    room.ready ??= [];
    // A game from before Community cards got its French deck cannot go on. Its players return to the lobby.
    if (room.match && room.match.opened === undefined) room.match = null;
    return room;
  }

  private save(room: StoredRoom, event?: GameEvent) {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO snapshot VALUES (1, ?)', JSON.stringify(room));
      if (event) this.ctx.storage.sql.exec('INSERT INTO events (value) VALUES (?)', JSON.stringify(event));
    });
  }

  private log(room: StoredRoom, event: string) {
    console.log(JSON.stringify({ room: room.code, round: room.match?.round ?? 0, event }));
  }

  private async schedule(room: StoredRoom) {
    await this.ctx.storage.setAlarm(this.botDue(room) ?? room.match?.deadline ?? room.expires);
  }

  /** When the bot whose turn it is makes its move, or null when it is not a bot's turn. */
  private botDue({ match, seats }: StoredRoom): number | null {
    if (!match?.actor || seats.find(seat => seat.id === match.actor)?.kind !== 'bot') return null;
    const { turnSeconds } = match.settings;
    return match.deadline! - turnSeconds * 1000 + botDelay(match.seed, match.turn, turnSeconds);
  }

  private keys(room: StoredRoom) {
    return this.env.KEYS.getByName(room.ownerKey);
  }

  async create(code: string, ownerKey: string, kind: Seat['kind'], allowAgents: boolean, name?: string): Promise<Result | null> {
    const token = issueToken();
    const key = await hash(token);
    if (this.read()) return null;
    const seat = name ? { id: crypto.randomUUID(), name, kind } : undefined;
    const access: Access = seat ? { role: 'player', host: true, seatId: seat.id } : { role: 'host', host: true };
    const room: StoredRoom = { code, ownerKey, allowAgents, settings: defaultSettings, seats: seat ? [seat] : [], match: null, ready: [],
      revision: 1, access: { [key]: access }, sequences: {}, expires: Date.now() + lobbyIdleMs };
    this.save(room);
    await this.schedule(room);
    this.log(room, 'create');
    return { room: code, token, role: access.role, seatId: seat?.id };
  }

  async admit(role: Exclude<Role, 'host'>, kind: Seat['kind'], name?: string): Promise<Result> {
    const token = issueToken();
    const key = await hash(token);
    const now = Date.now();
    const room = this.read();
    if (!room || !room.match && room.expires <= now) return failure('ROOM_MISSING');
    let seatId: string | undefined;
    if (role === 'player') {
      if (room.match) return failure('ROOM_LOCKED');
      if (kind === 'agent' && !room.allowAgents) return failure('AGENTS_DISABLED');
      if (room.seats.length >= maxSeats) return failure('ROOM_FULL');
      if (!name) return failure('INVALID_NAME');
      if (room.seats.some(seat => plain(seat.name) === plain(name))) return failure('DUPLICATE_NAME');
      seatId = crypto.randomUUID();
      room.seats.push({ id: seatId, name, kind });
    }
    if (role === 'spectator' && Object.values(room.access).filter(entry => entry.role === role).length >= maxSpectators) {
      return failure('SPECTATORS_FULL');
    }
    if (role === 'tv') {
      // One TV per room: a newly paired TV takes over from the old one.
      for (const [old, entry] of Object.entries(room.access)) if (entry.role === 'tv') delete room.access[old];
    }
    room.access[key] = { role, host: false, seatId };
    room.revision++;
    if (!room.match) room.expires = now + lobbyIdleMs;
    this.save(room);
    this.broadcast(room);
    this.log(room, 'join_' + role);
    if (!room.match) {
      await this.schedule(room);
      await this.keys(room).extendRoom(room.code, room.expires);
    }
    return { room: room.code, token, role, seatId };
  }

  async fetch(request: Request) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
    const room = await this.advance(Date.now());
    if (!room) return Response.json(failure('ROOM_MISSING'), { status: 404 });
    if (this.ctx.getWebSockets().length >= 100) return Response.json(failure('RATE_LIMIT'), { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ hits: [] } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(socket: WebSocket, message: Ack | Failure | Snapshot) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  private snapshot(room: StoredRoom, access: Access): Snapshot {
    return { type: 'view', view: project(room, access), serverTime: Date.now() };
  }

  private broadcast(room: StoredRoom, except?: WebSocket) {
    for (const socket of this.ctx.getWebSockets()) {
      const { key } = socket.deserializeAttachment() as Attachment;
      if (socket === except || !key) continue;
      const access = room.access[key];
      if (access) this.send(socket, this.snapshot(room, access));
      else {
        this.send(socket, failure('UNAUTHORIZED'));
        socket.close(1008);
      }
    }
  }

  /** Applies and stores one engine event, and tells every viewer except the one who caused it. */
  private async record(room: StoredRoom, event: GameEvent, except?: WebSocket) {
    const { phase } = room.match!;
    room.match = applyEvent(room.match!, event);
    room.ready = [];
    room.revision++;
    if (room.match.phase === 'finished') room.expires = event.at + resultIdleMs;
    this.save(room, event);
    this.broadcast(room, except);
    if (room.match.phase !== phase) this.log(room, room.match.phase);
    await this.schedule(room);
    if (room.match.phase === 'finished' && phase !== 'finished') await this.keys(room).releaseRoom(room.code);
  }

  /** Runs whatever is due. The alarm is the normal clock; reads call this too, so a late alarm never extends a turn. */
  private async advance(now: number): Promise<StoredRoom | null> {
    const room = this.read();
    if (!room) return null;
    const due = this.botDue(room);
    if (due) {
      const { actor, seed } = room.match!;
      const move = () => botMove(project(room, { role: 'player', host: false, seatId: actor! }), seed);
      if (due <= now) await this.record(room, { at: now, type: 'move', id: actor!, move: move() });
      return room;
    }
    const deadline = room.match?.deadline;
    if (deadline) {
      if (deadline <= now) await this.record(room, { at: now, type: 'tick' });
      return room;
    }
    if (room.expires > now) return room;
    for (const socket of this.ctx.getWebSockets()) {
      this.send(socket, failure('ROOM_CLOSED'));
      socket.close(1001);
    }
    this.ctx.storage.sql.exec('DELETE FROM events; DELETE FROM snapshot;');
    await this.keys(room).releaseRoom(room.code);
    this.log(room, 'closed');
    return null;
  }

  async alarm() {
    const room = await this.advance(Date.now());
    if (room) await this.schedule(room);
  }

  async webSocketMessage(socket: WebSocket, payload: string | ArrayBuffer) {
    const now = Date.now();
    const attachment = socket.deserializeAttachment() as Attachment;
    attachment.hits = attachment.hits.filter(at => at > now - 1000);
    if (attachment.hits.length >= 20) return this.send(socket, failure('RATE_LIMIT'));
    attachment.hits.push(now);
    socket.serializeAttachment(attachment);
    let data: unknown;
    try {
      if (typeof payload !== 'string' || payload.length > 4096) throw new Error();
      data = JSON.parse(payload);
    } catch {
      return this.send(socket, failure('BAD_INPUT'));
    }
    const parsed = clientMessage.safeParse(data);
    if (!parsed.success) return this.send(socket, failure('BAD_INPUT'));
    const message = parsed.data;
    const key = message.type === 'auth' ? await hash(message.token) : attachment.key;
    if (!await this.advance(now)) return this.send(socket, failure('ROOM_MISSING'));
    // Other messages can run during the calls above. Continue from what is stored now.
    const room = this.read();
    const access = key ? room?.access[key] : undefined;
    if (!room || !key || !access) {
      this.send(socket, failure('UNAUTHORIZED'));
      socket.close(1008);
      return;
    }
    if (message.type === 'auth') {
      socket.serializeAttachment({ ...attachment, key });
      return this.send(socket, this.snapshot(room, access));
    }
    this.send(socket, await this.act(room, access, key, message, now, socket));
  }

  webSocketClose(socket: WebSocket) { socket.close(); }
  webSocketError(socket: WebSocket) { socket.close(1011); }

  private async act(room: StoredRoom, access: Access, key: string, action: Action, now: number, socket: WebSocket): Promise<Ack | Failure> {
    const refuse = (code: ErrorCode, params?: Failure['params']) => failure(code, action.seq, params);
    if (action.seq <= (room.sequences[key] ?? 0)) return refuse('ALREADY_APPLIED');
    const reply = (extra?: Pick<Ack, 'pair' | 'replay'>): Ack =>
      ({ type: 'ack', seq: action.seq, view: project(room, access), serverTime: Date.now(), ...extra });
    const { match } = room;

    if (action.type === 'check' || action.type === 'call' || action.type === 'raise' || action.type === 'fold') {
      if (!access.seatId) return refuse('UNAUTHORIZED');
      if (!match) return refuse('WRONG_PHASE');
      const move: Move = action.type === 'raise' ? { type: 'raise', by: action.by } : { type: action.type };
      if (match.phase === 'betting' && match.actor === access.seatId && match.turn !== action.turn) return refuse('STALE_TURN', { turn: match.turn });
      const refused = refuseMove(match, access.seatId, move);
      if (refused) return refuse(refused, refused === 'RAISE_TOO_BIG' ? { max: optionsFor(match, access.seatId).maxRaise } : undefined);
      room.sequences[key] = action.seq;
      await this.record(room, { at: now, type: 'move', id: access.seatId, move }, socket);
      return reply();
    }

    if (action.type === 'ready') {
      if (!access.seatId) return refuse('UNAUTHORIZED');
      const needed = awaited(room);
      if (match?.round !== action.round || !needed.includes(access.seatId)) return refuse('WRONG_PHASE');
      room.sequences[key] = action.seq;
      if (!room.ready.includes(access.seatId)) room.ready.push(access.seatId);
      if (needed.every(id => room.ready.includes(id))) {
        await this.record(room, { at: now, type: 'tick' }, socket);
      } else {
        room.revision++;
        this.save(room);
        this.broadcast(room, socket);
      }
      return reply();
    }

    if (!access.host) return refuse('UNAUTHORIZED');
    switch (action.type) {
      case 'export_game': {
        const replay = this.replay(room);
        return replay ? reply({ replay }) : refuse('NOT_FINISHED');
      }
      case 'pair_tv': {
        const pair = await this.pair(room.code, now);
        return pair ? reply({ pair }) : refuse('INTERNAL');
      }
      case 'link_tv': {
        const screen = this.env.KEYS.getByName('screen:' + action.screen);
        if (!await screen.isWaiting()) return refuse('PAIR_EXPIRED');
        const admission = await this.admit('tv', 'human');
        if ('type' in admission) return refuse(admission.code);
        await screen.welcome(admission);
        room = this.read() ?? room;
        return reply();
      }
      case 'add_bot': {
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length >= maxSeats) return refuse('ROOM_FULL');
        const name = botNames.find(option => !room.seats.some(seat => plain(seat.name) === plain(option)))!;
        room.seats.push({ id: crypto.randomUUID(), name, kind: 'bot' });
        break;
      }
      case 'settings':
        if (match) return refuse('WRONG_PHASE');
        room.settings = action.settings;
        room.allowAgents = action.allowAgents;
        break;
      case 'remove_seat': {
        if (match) return refuse('WRONG_PHASE');
        if (!room.seats.some(seat => seat.id === action.seatId)) return refuse('SEAT_MISSING');
        room.seats = room.seats.filter(seat => seat.id !== action.seatId);
        for (const [holder, entry] of Object.entries(room.access)) {
          if (entry.seatId !== action.seatId) continue;
          if (entry.host) access = room.access[holder] = { role: 'host', host: true };
          else {
            delete room.access[holder];
            delete room.sequences[holder];
          }
        }
        break;
      }
      case 'start':
        if (match) return refuse('WRONG_PHASE');
        if (room.seats.length < minSeats) return refuse('TOO_FEW_SEATS', { min: minSeats });
        this.ctx.storage.sql.exec('DELETE FROM events');
        room.match = startMatch(room.seats.map(seat => seat.id), this.matchSettings(room.settings), issueToken(), now);
        break;
      case 'rematch':
        if (match?.phase !== 'finished') return refuse('NOT_FINISHED');
        // A finished room no longer counts towards the open-room limit, so it has to claim a place again.
        if (!await this.keys(room).reserveRoom(room.code, now, now + lobbyIdleMs)) return refuse('ROOM_LIMIT');
        room = this.read() ?? room;
        room.match = null;
        break;
    }
    room.sequences[key] = action.seq;
    room.revision++;
    room.expires = now + lobbyIdleMs;
    this.save(room);
    this.broadcast(room, socket);
    this.log(room, action.type);
    await this.schedule(room);
    await this.keys(room).extendRoom(room.code, room.match ? now + 5 * 3_600_000 : room.expires);
    return reply();
  }

  private matchSettings(settings: Settings): Settings {
    const seconds = this.env.PUBLIC_ORIGIN ? 0 : Number(this.env.DEV_TURN_SECONDS);
    return seconds >= 1 && seconds <= 600 ? { ...settings, turnSeconds: seconds } : settings;
  }

  /** The finished game as a seed and its events. It can be replayed exactly. */
  private replay(room: StoredRoom): Replay | null {
    const { match } = room;
    if (match?.phase !== 'finished') return null;
    const events = this.ctx.storage.sql.exec<{ value: string }>('SELECT value FROM events ORDER BY id').toArray()
      .map(row => JSON.parse(row.value) as GameEvent);
    return { version: 2, seats: room.seats.map(({ id, name }) => ({ id, name })), settings: match.settings, seed: match.seed,
      startedAt: match.startedAt, events, ranking: rankingOf(match) };
  }

  private async pair(room: string, now: number): Promise<Ack['pair']> {
    const expires = now + pairMs;
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = String(secureNumber(1_000_000)).padStart(6, '0');
      if (await this.env.KEYS.getByName('tv:' + code).reservePair(room, now, expires)) return { code, expires };
    }
    return undefined;
  }
}
