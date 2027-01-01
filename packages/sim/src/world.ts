import type { ActivityId, ContentPack, ItemId } from '@exiled-baron/content';
import { createRngStream, type RngState } from './rng.ts';

/** One random stream per system. Add a name here when a new system needs randomness. */
export const RNG_STREAMS = ['activity'] as const;
export type RngStreamName = (typeof RNG_STREAMS)[number];

export interface Person {
  /** Numeric runtime ID, assigned in creation order. */
  readonly id: number;
  /** Null only until the next tick assigns one. */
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
  /** Coins the barony holds. */
  treasury: number;
  /** Coins that ever entered the world, minus coins that left it. Must equal all coins held. */
  moneyIssued: number;
  /** Units held per item ID. */
  readonly stock: Record<ItemId, number>;
}

export interface WorldOptions {
  readonly seed: number;
  readonly population: number;
  readonly content: ContentPack;
  /** Starting coins. Defaults to 0. */
  readonly treasury?: number;
  /** Starting units per item ID. Defaults to none. */
  readonly stock?: Readonly<Record<ItemId, number>>;
}

export const DEFAULT_WORK_PRIORITY = 50;

export function createWorld({
  seed,
  population,
  content,
  treasury = 0,
  stock = {},
}: WorldOptions): WorldState {
  if (!Number.isSafeInteger(seed)) {
    throw new RangeError(`Seed must be a safe integer, got ${seed}`);
  }
  if (!Number.isSafeInteger(population) || population < 0) {
    throw new RangeError(`Population must be a non-negative integer, got ${population}`);
  }
  if (!Number.isSafeInteger(treasury) || treasury < 0) {
    throw new RangeError(`Treasury must be a non-negative integer, got ${treasury}`);
  }
  for (const [id, quantity] of Object.entries(stock)) {
    if (!content.items.some((item) => item.id === id)) {
      throw new RangeError(`Stock refers to an unknown item: ${id}`);
    }
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new RangeError(`Stock of ${id} must be a non-negative integer, got ${quantity}`);
    }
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
    treasury,
    moneyIssued: treasury,
    stock: { ...stock },
  };
}
