import type { ActivityId, ContentPack } from '@exiled-baron/content';
import { createRngStream, type RngState } from './rng.ts';

/** One random stream per system. Add a name here when a new system needs randomness. */
export const RNG_STREAMS = ['activity'] as const;
export type RngStreamName = (typeof RNG_STREAMS)[number];

export interface Person {
  /** Numeric runtime ID, assigned in creation order. */
  readonly id: number;
  /** Null only until the first tick assigns one. */
  activityId: ActivityId | null;
  ticksRemaining: number;
}

/** Everything that decides the future of the simulation, as plain integer data. */
export interface WorldState {
  readonly seed: number;
  tick: number;
  /** 0 to 100. Nudges how often people choose work; never orders anyone directly. */
  workPriority: number;
  /** In ascending ID order. */
  readonly people: Person[];
  readonly rng: Record<RngStreamName, RngState>;
}

export interface WorldOptions {
  readonly seed: number;
  readonly population: number;
  readonly content: ContentPack;
}

export const DEFAULT_WORK_PRIORITY = 50;

export function createWorld({ seed, population }: WorldOptions): WorldState {
  if (!Number.isSafeInteger(seed)) {
    throw new RangeError(`Seed must be a safe integer, got ${seed}`);
  }
  if (!Number.isSafeInteger(population) || population < 0) {
    throw new RangeError(`Population must be a non-negative integer, got ${population}`);
  }
  return {
    seed,
    tick: 0,
    workPriority: DEFAULT_WORK_PRIORITY,
    people: Array.from({ length: population }, (_, index) => ({
      id: index + 1,
      activityId: null,
      ticksRemaining: 0,
    })),
    rng: { activity: createRngStream(seed, 'activity') },
  };
}
