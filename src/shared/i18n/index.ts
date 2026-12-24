import en from './en.json';
import type { ErrorCode } from '../protocol';

type Complete = { rules: { title: string; text: string[] }[]; errors: Record<ErrorCode, string> };
/** English is the only language (GAME_RULES.md §6). The type check fails when an error has no text. */
export const catalog: Complete & typeof en = en;
