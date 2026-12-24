import { z } from 'zod';

export const minSeats = 2;
export const maxSeats = 8;
export const foldPenalty = 10;
/** How many shared cards are open in each betting round of Community cards: none, flop, turn and river. */
export const openByStage = [0, 3, 4, 5] as const;
export const maxGameMs = 4 * 3_600_000;
export const dealMs = 3000;
export const sharedMs = 3000;
export const revealMs = 10_000;

/** Limits, steps and defaults from GAME_RULES.md §4.1. */
export const limits = {
  rounds: { min: 1, max: 30, step: 1, initial: 10 },
  startingChips: { min: 10, max: 200, step: 10, initial: 30 },
  ante: { min: 1, max: 10, step: 1, initial: 1 },
  capChips: { min: 1, max: 50, step: 1, initial: 5 },
  turnSeconds: { min: 10, max: 60, step: 5, initial: 20 },
  comeback: { min: 0, max: 30, step: 5, initial: 10 },
} as const;
export type NumberSetting = keyof typeof limits;

const amount = (key: NumberSetting) => z.number().int().min(limits[key].min).max(limits[key].max);
export const fullSettings = z.object({
  mode: z.enum(['classic', 'community']),
  end: z.enum(['rounds', 'elimination']),
  cap: z.enum(['stack', 'fixed', 'none']),
  rounds: amount('rounds'),
  startingChips: amount('startingChips'),
  ante: amount('ante'),
  capChips: amount('capChips'),
  turnSeconds: amount('turnSeconds'),
  comeback: amount('comeback'),
}).strict();
export type Settings = z.infer<typeof fullSettings>;
export const defaultSettings: Settings = {
  mode: 'classic', end: 'rounds', cap: 'stack', rounds: limits.rounds.initial, startingChips: limits.startingChips.initial, ante: limits.ante.initial,
  capChips: limits.capChips.initial, turnSeconds: limits.turnSeconds.initial, comeback: limits.comeback.initial,
};
/** A change to some settings. It has no defaults, so what is left out stays as it was. */
export const partialSettings = fullSettings.partial();
