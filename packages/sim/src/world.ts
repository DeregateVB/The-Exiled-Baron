import type { ContentPack, DungeonId, ItemId } from '@exiled-baron/content';
import type { Appointment } from './appointments.ts';
import type { Bounty, Expedition } from './guild.ts';
import type { CaravanVisit } from './market.ts';
import type { Person } from './minds.ts';
import { appoint } from './office.ts';
import { createRngStream, nextInt, type RngState } from './rng.ts';

/** One random stream per system. Add a name here when a new system needs randomness. */
export const RNG_STREAMS = [
  /** How long activities take. */
  'activity',
  /** Whether skimming is noticed. */
  'audit',
  /** What the caravan is interested in. */
  'caravan',
  /** How long parties delve, how it goes, who is hurt and what they bring home. */
  'expedition',
  /** Ties between equally good choices, and how needy people are when a world starts. */
  'mind',
  /** How talks go. */
  'talk',
] as const;
export type RngStreamName = (typeof RNG_STREAMS)[number];

/** Everything that decides the future of the simulation, as plain integer data. */
export interface WorldState {
  readonly seed: number;
  tick: number;
  /** 0 to 100. Nudges how often people choose work; never orders anyone directly. */
  workPriority: number;
  /** In ascending ID order, the dead included. */
  readonly people: Person[];
  /** The roles people hold, in ascending order of the holder's ID. */
  readonly appointments: Appointment[];
  readonly rng: Record<RngStreamName, RngState>;
  /** Coins the barony holds. */
  treasury: number;
  /** Coins that ever entered the world, minus coins that left it. Must equal all coins held. */
  moneyIssued: number;
  /** Units held per item ID. */
  readonly stock: Record<ItemId, number>;
  /** How restless each dungeon is, from 0 to its `maxPressure`. 0 if missing. */
  readonly dungeonPressure: Record<DungeonId, number>;
  /** Neither paid nor cancelled yet, in ascending ID order. */
  readonly bounties: Bounty[];
  nextBountyId: number;
  /** Parties that are away, in the order in which they left. */
  readonly expeditions: Expedition[];
  /** Coins per unit. An item that is missing costs its base price. */
  readonly marketPrice: Record<ItemId, number>;
  /** Samples of `marketPrice`, oldest first, at most PRICE_SAMPLES_KEPT per item. */
  readonly priceHistory: Record<ItemId, number[]>;
  /** Coins the caravan carries, between its visits too. */
  caravanReserve: number;
  nextCaravanTick: number;
  /** Null before the first one. */
  lastCaravanVisit: CaravanVisit | null;
}

export interface WorldOptions {
  readonly seed: number;
  /** The first people of the starting cast. Any beyond its size have no name, traits or role. */
  readonly population: number;
  readonly content: ContentPack;
  /** Starting coins. Defaults to 0. */
  readonly treasury?: number;
  /** Starting units per item ID. Defaults to none. */
  readonly stock?: Readonly<Record<ItemId, number>>;
}

export const DEFAULT_WORK_PRIORITY = 50;
/** High enough that some people look after themselves first, so a new village is not in lockstep. */
const MAX_STARTING_NEED = 8000;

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
  const rng = {
    activity: createRngStream(seed, 'activity'),
    audit: createRngStream(seed, 'audit'),
    caravan: createRngStream(seed, 'caravan'),
    expedition: createRngStream(seed, 'expedition'),
    mind: createRngStream(seed, 'mind'),
    talk: createRngStream(seed, 'talk'),
  };
  const people = Array.from({ length: population }, (_, index) =>
    createPerson(index + 1, content, rng.mind),
  );
  const world: WorldState = {
    seed,
    tick: 0,
    workPriority: DEFAULT_WORK_PRIORITY,
    people,
    appointments: [],
    rng,
    treasury,
    moneyIssued: treasury,
    stock: { ...stock },
    dungeonPressure: Object.fromEntries(content.dungeons.map(({ id }) => [id, 0])),
    bounties: [],
    nextBountyId: 1,
    expeditions: [],
    marketPrice: Object.fromEntries(content.items.map(({ id, basePrice }) => [id, basePrice])),
    priceHistory: Object.fromEntries(content.items.map(({ id, basePrice }) => [id, [basePrice]])),
    caravanReserve: 0,
    nextCaravanTick: content.caravan.intervalTicks,
    lastCaravanVisit: null,
  };
  appointCast(world, content);
  return world;
}

function createPerson(id: number, content: ContentPack, rng: RngState): Person {
  const member = content.cast[id - 1];
  const needs: Person['needs'] = {};
  for (const needId of content.needs.map((need) => need.id).sort()) {
    needs[needId] = nextInt(rng, 0, MAX_STARTING_NEED);
  }
  return {
    id,
    name: member?.name ?? null,
    alive: true,
    activityId: null,
    recipeId: null,
    ticksRemaining: 0,
    companionId: null,
    needs,
    traits: [...(member?.traits ?? [])],
    routineId: member?.routineId ?? null,
    reasons: [],
    memories: [],
    relationships: [],
    purse: 0,
    injuredTicks: 0,
    lastRefusal: null,
  };
}

/** Gives the cast their roles. Patrons come first in the cast, so they are always there already. */
function appointCast(world: WorldState, content: ContentPack): void {
  const idOf = new Map(content.cast.map((member, index) => [member.id, index + 1]));
  for (const { id } of world.people) {
    const role = content.cast[id - 1]?.role;
    if (role) {
      const patronId = role.appointedBy === null ? null : (idOf.get(role.appointedBy) ?? null);
      appoint(world, id, role.jobId, patronId, role);
    }
  }
}
