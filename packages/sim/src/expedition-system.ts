import type { DungeonDef, ItemId } from '@exiled-baron/content';
import {
  type Bounty,
  dangerOf,
  type Expedition,
  type ExpeditionOutcome,
  readinessOf,
  release,
  removeBounty,
  removeExpedition,
  type Report,
} from './guild.ts';
import { changeFeeling, clamp, feelingFor, type Person, remember } from './minds.ts';
import { endAppointment, FRIENDLY_FEELING, personOf } from './office.ts';
import { nextInt } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** With this many people left or fewer, nobody dies: an injury takes the place of a death. */
export const SAFE_VILLAGE_SIZE = 5;

/** A party exactly as strong as the danger wins this often. Each point of difference adds or takes 2. */
const EVEN_WIN_PERCENT = 50;
const WIN_PERCENT_PER_STRENGTH = 2;
const MIN_WIN_PERCENT = 5;
const MAX_WIN_PERCENT = 95;
/** Of the parties that do not win. The rest retreat unharmed. */
const INJURY_PERCENT = 35;
const DANGER_PER_DEATH_PERCENT = 4;
const MAX_DEATH_PERCENT = 25;
const MIN_INJURED_TICKS = 1200;
const MAX_INJURED_TICKS = 3600;
/** Losing someone brings the survivors closer. */
const SURVIVOR_FEELING = 10;

/** Dungeons grow more dangerous, wounds heal, and parties travel, delve and come home. */
export function runExpeditions(world: WorldState, content: SimContent, report: Report): void {
  for (const { id, maxPressure, pressureRiseTicks } of content.dungeons) {
    if (world.tick > 0 && world.tick % pressureRiseTicks === 0) {
      world.dungeonPressure[id] = Math.min((world.dungeonPressure[id] ?? 0) + 1, maxPressure);
    }
  }
  for (const person of world.people) {
    if (person.alive && person.injuredTicks > 0) {
      person.injuredTicks -= 1;
    }
  }
  for (const expedition of [...world.expeditions]) {
    expedition.ticksRemaining -= 1;
    if (expedition.ticksRemaining > 0) {
      continue;
    }
    const dungeon = content.dungeonById.get(expedition.dungeonId);
    const bounty = world.bounties.find(({ id }) => id === expedition.bountyId);
    if (!dungeon || !bounty) {
      throw new Error(`The expedition for bounty ${expedition.bountyId} has lost its goal`);
    }
    if (expedition.phase === 'travel') {
      expedition.phase = 'delve';
      const { minDelveTicks, maxDelveTicks } = dungeon;
      expedition.ticksRemaining = nextInt(world.rng.expedition, minDelveTicks, maxDelveTicks);
    } else {
      comeHome(world, content, expedition, bounty, dungeon, report);
    }
  }
}

function comeHome(
  world: WorldState,
  content: SimContent,
  { bountyId, dungeonId, partyIds }: Expedition,
  bounty: Bounty,
  dungeon: DungeonDef,
  report: Report,
): void {
  const party = partyIds.map((id) => personOf(world, id));
  const outcome = rollOutcome(world, content, party, dungeon);
  removeExpedition(world, bountyId);
  party.forEach(release);

  let victim: Person | null = null;
  let loot: Record<ItemId, number> = {};
  switch (outcome) {
    case 'success':
      payOut(bounty, party);
      removeBounty(world, bountyId);
      world.dungeonPressure[dungeonId] = Math.max(
        (world.dungeonPressure[dungeonId] ?? 0) - dungeon.pressureRelief,
        0,
      );
      loot = bringLoot(world, dungeon, party.length);
      rememberAll(world, party, 'expedition_won');
      break;
    case 'retreat':
      rememberAll(world, party, 'expedition_retreated');
      break;
    case 'injury':
      victim = pickVictim(world, party);
      injure(world, victim, party);
      break;
    case 'death':
      victim = pickVictim(world, party);
      die(world, victim, party);
      break;
  }
  report({
    type: 'returned',
    tick: world.tick,
    bountyId,
    dungeonId,
    partyIds,
    outcome,
    victimId: victim?.id ?? null,
    reward: outcome === 'success' ? bounty.reward : 0,
    loot,
  });
}

function rollOutcome(
  world: WorldState,
  content: SimContent,
  party: readonly Person[],
  dungeon: DungeonDef,
): ExpeditionOutcome {
  const { expedition: rng } = world.rng;
  const danger = dangerOf(world, dungeon);
  const strength = party.reduce((sum, person) => sum + readinessOf(world, content, person), 0);
  const winPercent = clamp(
    EVEN_WIN_PERCENT + (strength - danger) * WIN_PERCENT_PER_STRENGTH,
    MIN_WIN_PERCENT,
    MAX_WIN_PERCENT,
  );
  if (nextInt(rng, 1, 100) <= winPercent) {
    return 'success';
  }
  const deathPercent = clamp(Math.floor(danger / DANGER_PER_DEATH_PERCENT), 1, MAX_DEATH_PERCENT);
  const roll = nextInt(rng, 1, 100);
  if (roll <= deathPercent) {
    const living = world.people.filter(({ alive }) => alive).length;
    return living > SAFE_VILLAGE_SIZE ? 'death' : 'injury';
  }
  return roll <= deathPercent + INJURY_PERCENT ? 'injury' : 'retreat';
}

/** Equal shares. Coins that are left over go one each to those who come first by ID. */
function payOut({ reward }: Bounty, party: readonly Person[]): void {
  const share = Math.floor(reward / party.length);
  const leftOver = reward % party.length;
  party.forEach((person, index) => {
    person.purse += share + (index < leftOver ? 1 : 0);
  });
}

/** Each member draws one entry of the loot table. */
function bringLoot(
  world: WorldState,
  { lootTable }: DungeonDef,
  partySize: number,
): Record<ItemId, number> {
  const { expedition: rng } = world.rng;
  const loot: Record<ItemId, number> = {};
  const totalWeight = lootTable.reduce((sum, { weight }) => sum + weight, 0);
  for (let i = 0; i < partySize; i++) {
    let draw = nextInt(rng, 1, totalWeight);
    const entry = lootTable.find(({ weight }) => (draw -= weight) <= 0);
    if (entry) {
      const { itemId, minQty, maxQty } = entry;
      const quantity = nextInt(rng, minQty, maxQty);
      loot[itemId] = (loot[itemId] ?? 0) + quantity;
      world.stock[itemId] = (world.stock[itemId] ?? 0) + quantity;
    }
  }
  return loot;
}

function pickVictim(world: WorldState, party: readonly Person[]): Person {
  const victim = party[nextInt(world.rng.expedition, 0, party.length - 1)];
  if (!victim) {
    throw new Error('An expedition has no party');
  }
  return victim;
}

function rememberAll(
  { tick }: WorldState,
  people: readonly Person[],
  code: 'expedition_won' | 'expedition_retreated',
): void {
  for (const person of people) {
    remember(person, { tick, code, personId: null });
  }
}

function injure(world: WorldState, victim: Person, party: readonly Person[]): void {
  const { tick } = world;
  // A second wound never shortens the first.
  victim.injuredTicks = Math.max(
    victim.injuredTicks,
    nextInt(world.rng.expedition, MIN_INJURED_TICKS, MAX_INJURED_TICKS),
  );
  remember(victim, { tick, code: 'injured', personId: null });
  for (const other of concerned(world, victim, party)) {
    remember(other, { tick, code: 'friend_injured', personId: victim.id });
  }
}

/** The record stays in the world, with the purse, feelings and memories they had. */
function die(world: WorldState, victim: Person, party: readonly Person[]): void {
  const { tick } = world;
  victim.alive = false;
  victim.injuredTicks = 0;
  victim.lastRefusal = null;
  remember(victim, { tick, code: 'died', personId: null });
  endAppointment(world, victim.id, 'died');
  for (const other of concerned(world, victim, party)) {
    remember(other, { tick, code: 'ally_died', personId: victim.id });
  }
  const survivors = party.filter((person) => person !== victim);
  for (const person of survivors) {
    for (const other of survivors.filter((candidate) => candidate !== person)) {
      changeFeeling(person, other.id, SURVIVOR_FEELING);
    }
  }
}

/** The rest of the party, and friends who stayed at home. */
function concerned({ people }: WorldState, victim: Person, party: readonly Person[]): Person[] {
  return people.filter(
    (person) =>
      person.alive &&
      person !== victim &&
      (party.includes(person) || feelingFor(person, victim.id) >= FRIENDLY_FEELING),
  );
}
