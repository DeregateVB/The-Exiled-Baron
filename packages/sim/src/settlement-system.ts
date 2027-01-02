import type { EventDef, EventId, ItemId, NewcomersDef, RoutineId, TierDef, TraitId } from '@exiled-baron/content';
import { effectsWith, placeEffects, sumOf } from './building-effects.ts';
import { chronicle } from './chronicle.ts';
import { type DistrictReport, heatOfPlots, villageStats } from './district.ts';
import { createPerson, NEED_MAX, type Person, remember } from './minds.ts';
import { rollGrowth, rollTalent, statOf } from './progression.ts';
import { nextInt, type RngState } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** At one time, the dead included until they are archived. Keeps saves small and every tick fast. */
export const MAX_PEOPLE = 60;
/** They had a long way, but nobody arrives desperate. */
const MAX_ARRIVAL_NEED = NEED_MAX / 2;

/** News for the host, like DistrictReport. Fields that do not apply are 0, empty or null. */
export interface EventReport {
  readonly type: 'event';
  readonly tick: number;
  readonly eventId: EventId;
  /** Gained by the treasury. */
  readonly coins: number;
  readonly goodsLost: Readonly<Record<ItemId, number>>;
  /** Added to the pressure of a dungeon. */
  readonly pressure: number;
  /** With the name, because the host has never heard of them. */
  readonly newcomer: { readonly id: number; readonly name: string | null } | null;
}

/** Once per day the tier follows the state of the village, and at fixed times something may happen. */
export function runSettlement(
  world: WorldState,
  content: SimContent,
  report: (entry: DistrictReport | EventReport) => void,
): void {
  const { tick } = world;
  if (tick === 0) {
    return;
  }
  if (tick % content.ticksPerDay === 0) {
    const from = world.tierId;
    const to = tierFor(world, content).id;
    if (to !== from) {
      const rank = (id: string): number => content.tiers.findIndex((tier) => tier.id === id);
      world.tierId = to;
      chronicle(world, 'tier_changed', { contentId: to, value: rank(to) > rank(from) ? 1 : -1 });
      report({ type: 'tierChanged', tick, from, to });
    }
  }
  if (tick % content.eventIntervalTicks === 0) {
    const event = rollEvent(world, content);
    if (event) {
      report({ ...NOTHING, tick, eventId: event.id, ...happen(world, content, event) });
    }
  }
}

const NOTHING = { type: 'event', coins: 0, goodsLost: {}, pressure: 0, newcomer: null } as const;

/** The largest one whose conditions are met. A village that shrinks or decays falls back. */
function tierFor(world: WorldState, content: SimContent): TierDef {
  const { population, buildings, averageHazard } = villageStats(world, content);
  const tier = content.tiers.findLast(
    ({ minPopulation, minBuildings, maxHazard }) =>
      population >= minPopulation && buildings >= minBuildings && averageHazard <= maxHazard,
  );
  if (!tier) {
    throw new Error('Content has no tier for every settlement');
  }
  return tier;
}

/** One draw decides for all of them, so at most one happens. There is no pity timer. */
function rollEvent(world: WorldState, content: SimContent): EventDef | null {
  const { averageHazard } = villageStats(world, content);
  let draw = nextInt(world.rng.events, 1, 100);
  for (const event of content.events) {
    if (isPossible(world, content, event)) {
      draw -= event.chance + event.chancePerHazard * averageHazard;
      if (draw <= 0) {
        return event;
      }
    }
  }
  return null;
}

/** Whether it could change anything now. */
function isPossible(world: WorldState, content: SimContent, { minTierId, effect }: EventDef): boolean {
  const rank = (id: string | null): number => content.tiers.findIndex((tier) => tier.id === id);
  if (rank(world.tierId) < rank(minTierId)) {
    return false;
  }
  switch (effect.id) {
    case 'welcome_newcomer': {
      const { population, beds } = villageStats(world, content);
      const limit = content.tiers.find(({ id }) => id === world.tierId)?.populationLimit ?? 0;
      return population < Math.min(beds, limit) && world.people.length < MAX_PEOPLE;
    }
    case 'tax_purses':
      return world.people.some((person) => taxOf(person, effect.percent) > 0);
    case 'mint_toll':
      return world.plots.some(({ roadTo }) => roadTo.length > 0);
    case 'lose_stock':
      return effect.itemIds.some((id) => (world.stock[id] ?? 0) > 0);
    case 'raise_pressure': {
      const maxPressure = content.dungeonById.get(effect.dungeonId)?.maxPressure ?? 0;
      return (world.dungeonPressure[effect.dungeonId] ?? 0) < maxPressure;
    }
  }
}

function happen(
  world: WorldState,
  content: SimContent,
  { id: eventId, effect }: EventDef,
): Partial<Pick<EventReport, 'coins' | 'goodsLost' | 'pressure' | 'newcomer'>> {
  switch (effect.id) {
    case 'welcome_newcomer': {
      const { id, name } = welcome(world, content);
      return { newcomer: { id, name } };
    }
    case 'tax_purses': {
      let coins = 0;
      for (const person of world.people) {
        const tax = taxOf(person, effect.percent);
        person.purse -= tax;
        coins += tax;
      }
      world.treasury += coins;
      return { coins };
    }
    case 'mint_toll': {
      const heat = heatOfPlots(world, content);
      const landValue = world.plots.reduce(
        (sum, { roadTo }, index) => sum + (roadTo.length > 0 ? (heat[index]?.landValue ?? 0) : 0),
        0,
      );
      const coins = effect.coins + Math.floor(landValue / effect.landValuePerCoin);
      world.treasury += coins;
      world.moneyIssued += coins;
      return { coins };
    }
    case 'lose_stock': {
      const inStock = effect.itemIds.filter((id) => (world.stock[id] ?? 0) > 0);
      const itemId = pick(world.rng.events, inStock);
      const stock = world.stock[itemId] ?? 0;
      const wanted = nextInt(world.rng.events, 1, effect.maxQuantity);
      const vigilance = Math.max(
        0,
        ...world.people
          .filter(({ alive }) => alive)
          .map((person) => statOf(content, person, 'stat.vigilance', { tick: world.tick })),
      );
      const guarded = sumOf(effectsWith(placeEffects(world, content), 'vigilance'), ({ points }) => points);
      const quantity = Math.min(Math.max(wanted - vigilance - guarded, 1), stock);
      world.stock[itemId] = stock - quantity;
      return { goodsLost: { [itemId]: quantity } };
    }
    case 'raise_pressure': {
      const { dungeonId, points } = effect;
      const before = world.dungeonPressure[dungeonId] ?? 0;
      const maxPressure = content.dungeonById.get(dungeonId)?.maxPressure ?? 0;
      const after = Math.min(before + points, maxPressure);
      world.dungeonPressure[dungeonId] = after;
      for (const expedition of world.expeditions) {
        expedition.omen ||= expedition.dungeonId === dungeonId;
      }
      chronicle(world, 'rare_omen', { contentId: eventId, value: after - before });
      return { pressure: after - before };
    }
  }
}

/** The purses of the dead stay out of reach. */
function taxOf({ alive, purse }: Person, percent: number): number {
  return alive ? Math.floor((purse * percent) / 100) : 0;
}

function welcome(world: WorldState, content: SimContent): Person {
  const { events: rng } = world.rng;
  const { names, traitIds, maxTraits, routineIds }: NewcomersDef = content.newcomers;
  const present = new Set(world.people.map(({ name }) => name));
  const archived = new Set(world.archive.map(({ name }) => name));
  const unused = names.filter((name) => !present.has(name) && !archived.has(name));
  // Only once every name has been used does one come back.
  const free = unused.length > 0 ? unused : names.filter((name) => !present.has(name));
  const candidates: TraitId[] = [...traitIds];
  const traits: TraitId[] = [];
  for (let left = nextInt(rng, 0, maxTraits); left > 0; left--) {
    traits.push(...candidates.splice(nextInt(rng, 0, candidates.length - 1), 1));
  }
  const needs: Person['needs'] = {};
  for (const { id } of content.needs) {
    needs[id] = nextInt(rng, 0, MAX_ARRIVAL_NEED);
  }
  const person = createPerson({
    id: world.nextPersonId,
    name: free.length > 0 ? pick(rng, free) : null,
    traits: traits.sort(),
    routineId: pick<RoutineId>(rng, routineIds),
    needs,
    joinedTick: world.tick,
    ...rollGrowth(world.rng.progression, content, rollTalent(world.rng.progression, content)),
  });
  world.nextPersonId += 1;
  remember(person, { tick: world.tick, code: 'arrived', personId: null });
  world.people.push(person);
  return person;
}

function pick<T>(rng: RngState, entries: readonly T[]): T {
  const entry = entries[nextInt(rng, 0, entries.length - 1)];
  if (entry === undefined) {
    throw new Error('There is nothing to pick from');
  }
  return entry;
}
