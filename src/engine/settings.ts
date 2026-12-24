import { z } from 'zod';

export const minSeats = 2;
export const maxSeats = 8;
export const foldTenPenalty = 10;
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

const amount = (key: NumberSetting) => z.number().int().min(limits[key].min).max(limits[key].max).default(limits[key].initial);
export const settingsSchema = z.object({
  mode: z.enum(['classic', 'community']).default('classic'),
  end: z.enum(['rounds', 'elimination']).default('rounds'),
  cap: z.enum(['stack', 'fixed', 'none']).default('stack'),
  rounds: amount('rounds'),
  startingChips: amount('startingChips'),
  ante: amount('ante'),
  capChips: amount('capChips'),
  turnSeconds: amount('turnSeconds'),
  comeback: amount('comeback'),
}).strict();
export type Settings = z.infer<typeof settingsSchema>;
export const defaultSettings: Settings = settingsSchema.parse({});
