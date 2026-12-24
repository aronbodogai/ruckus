import type { GameKeys } from './keys';
import type { Room } from './room';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  KEYS: DurableObjectNamespace<GameKeys>;
  ASSETS: Fetcher;
  PUBLIC_ORIGIN?: string;
  MCP_DEV_LOGIN?: string;
  /** Local playtests only: seconds per turn for slow MCP clients. Ignored when PUBLIC_ORIGIN is set. */
  DEV_TURN_SECONDS?: string;
}
