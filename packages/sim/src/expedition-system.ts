import type { DungeonDef, ItemId, StatId } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import { effectsWith, placeEffects } from './building-effects.ts';
import { chronicle } from './chronicle.ts';
import type { DistrictReport } from './district.ts';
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
import { changeFeeling, clamp, feelingFor, FRIENDLY_FEELING, type Person, remember } from './minds.ts';
import { endAppointment, personOf } from './office.ts';
import { cheatsDeath, countDeed, statOf, train } from './progression.ts';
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
/** However lucky a party is. */
const MIN_INJURY_PERCENT = 10;
/** A success this unlikely goes into the chronicle. */
const MAJOR_WIN_PERCENT = 35;
const DANGER_PER_DEATH_PERCENT = 4;
const MAX_DEATH_PERCENT = 25;
const MIN_INJURED_TICKS = 1200;
const MAX_INJURED_TICKS = 3600;
/** Losing someone brings the survivors closer. */
const SURVIVOR_FEELING = 10;

/** Dungeons grow more dangerous, wounds heal, and parties travel, delve and come home. */
export function runExpeditions(
  world: WorldState,
  content: SimContent,
  report: Report,
  reportDistrict: (entry: DistrictReport) => void,
): void {
  for (const { id, maxPressure, pressureRiseTicks } of content.dungeons) {
    if (world.tick > 0 && world.tick % pressureRiseTicks === 0) {
      world.dungeonPressure[id] = Math.min((world.dungeonPressure[id] ?? 0) + 1, maxPressure);
    }
  }
  for (const person of world.people) {
    if (person.alive && person.injuredTicks > 0) {
      person.injuredTicks -= 1;
      if (person.injuredTicks === 0) {
        countDeed(world, content, person, 'deed.recoveries');
      }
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
      comeHome(world, content, expedition, bounty, dungeon, report, reportDistrict);
    }
  }
}

function comeHome(
  world: WorldState,
  content: SimContent,
  { bountyId, dungeonId, partyIds, omen }: Expedition,
  bounty: Bounty,
  dungeon: DungeonDef,
  report: Report,
  reportDistrict: (entry: DistrictReport) => void,
): void {
  const party = partyIds.map((id) => personOf(world, id));
  const { winPercent, outcome: rolled } = rollOutcome(world, content, party, dungeon);
  let outcome = rolled;
  removeExpedition(world, bountyId);
  party.forEach(release);

  const victim = outcome === 'injury' || outcome === 'death' ? pickVictim(world, party) : null;
  const escaped = outcome === 'death' && victim !== null && cheatsDeath(world, content, victim);
  if (escaped) {
    outcome = 'injury';
    chronicle(world, 'expedition_escape', { personId: victim?.id ?? null, contentId: dungeonId });
  }
  let loot: Record<ItemId, number> = {};
  switch (outcome) {
    case 'success':
      payOut(bounty, party);
      removeBounty(world, bountyId);
      world.dungeonPressure[dungeonId] = Math.max(
        (world.dungeonPressure[dungeonId] ?? 0) - dungeon.pressureRelief,
        0,
      );
      loot = bringLoot(world, content, dungeon, party);
      rememberAll(world, party, 'expedition_won');
      if (winPercent <= MAJOR_WIN_PERCENT) {
        chronicle(world, 'expedition_major_win', {
          personId: party[0]?.id ?? null,
          contentId: dungeonId,
          value: winPercent,
        });
      }
      break;
    case 'retreat':
      rememberAll(world, party, 'expedition_retreated');
      break;
    case 'injury':
      if (victim) {
        injure(world, content, victim, party, escaped);
      }
      break;
    case 'death':
      if (victim) {
        chronicle(world, 'expedition_death', { personId: victim.id, contentId: dungeonId });
        die(world, content, victim, party, reportDistrict);
      }
      break;
  }
  learn(world, content, party, dungeon, outcome === 'success', omen);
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

/** Everyone who came home alive takes something from it, and learns from the others. */
function learn(
  world: WorldState,
  content: SimContent,
  party: readonly Person[],
  { id, training }: DungeonDef,
  won: boolean,
  omen: boolean,
): void {
  const lessons = won
    ? training
    : Object.fromEntries(
        (Object.entries(training) as [StatId, number][]).map(([key, xp]) => [key, Math.floor(xp / 2)]),
      );
  for (const person of party.filter(({ alive }) => alive)) {
    train(world, content, person, lessons, party);
    countDeed(world, content, person, 'deed.expeditions');
    if (won) {
      countDeed(world, content, person, id);
    }
    if (omen) {
      countDeed(world, content, person, 'deed.tides');
    }
  }
}

function rollOutcome(
  world: WorldState,
  content: SimContent,
  party: readonly Person[],
  dungeon: DungeonDef,
): { readonly outcome: ExpeditionOutcome; readonly winPercent: number } {
  const { expedition: rng } = world.rng;
  const danger = dangerOf(world, dungeon);
  const strength = party.reduce((sum, person) => sum + readinessOf(world, content, person, dungeon.id), 0);
  const winPercent = clamp(
    EVEN_WIN_PERCENT + (strength - danger) * WIN_PERCENT_PER_STRENGTH,
    MIN_WIN_PERCENT,
    MAX_WIN_PERCENT,
  );
  if (nextInt(rng, 1, 100) <= winPercent) {
    return { outcome: 'success', winPercent };
  }
  // Luck and quick feet of the whole party, on average.
  const context = { tick: world.tick, dungeonId: dungeon.id };
  const escape = Math.floor(
    party.reduce((sum, person) => sum + statOf(content, person, 'stat.escape', context), 0) / party.length,
  );
  const deathPercent = clamp(
    Math.floor(danger / DANGER_PER_DEATH_PERCENT) - escape,
    1,
    MAX_DEATH_PERCENT,
  );
  const injuryPercent = Math.max(INJURY_PERCENT - escape, MIN_INJURY_PERCENT);
  const roll = nextInt(rng, 1, 100);
  if (roll <= deathPercent) {
    const living = world.people.filter(({ alive }) => alive).length;
    return { outcome: living > SAFE_VILLAGE_SIZE ? 'death' : 'injury', winPercent };
  }
  return { outcome: roll <= deathPercent + injuryPercent ? 'injury' : 'retreat', winPercent };
}

/** Equal shares. Coins that are left over go one each to those who come first by ID. */
function payOut({ reward }: Bounty, party: readonly Person[]): void {
  const share = Math.floor(reward / party.length);
  const leftOver = reward % party.length;
  party.forEach((person, index) => {
    person.purse += share + (index < leftOver ? 1 : 0);
  });
}

/** Each member draws one entry of the loot table. A good eye may find one unit more, and buildings may add some. */
function bringLoot(
  world: WorldState,
  content: SimContent,
  { id: dungeonId, lootTable }: DungeonDef,
  party: readonly Person[],
): Record<ItemId, number> {
  const { expedition: rng } = world.rng;
  const loot: Record<ItemId, number> = {};
  const totalWeight = lootTable.reduce((sum, { weight }) => sum + weight, 0);
  for (const person of party) {
    let draw = nextInt(rng, 1, totalWeight);
    const entry = lootTable.find(({ weight }) => (draw -= weight) <= 0);
    if (entry) {
      const { itemId, minQty, maxQty } = entry;
      const chance = statOf(content, person, 'stat.loot', { tick: world.tick, dungeonId });
      const extra = chance > 0 && nextInt(rng, 1, 100) <= chance ? 1 : 0;
      const quantity = nextInt(rng, minQty, maxQty) + extra;
      loot[itemId] = (loot[itemId] ?? 0) + quantity;
      world.stock[itemId] = (world.stock[itemId] ?? 0) + quantity;
    }
  }
  for (const { itemId, quantity } of effectsWith(placeEffects(world, content), 'extra_loot')) {
    loot[itemId] = (loot[itemId] ?? 0) + quantity;
    world.stock[itemId] = (world.stock[itemId] ?? 0) + quantity;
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

/** `severe` is the worst that can happen to someone who lives. */
function injure(
  world: WorldState,
  content: SimContent,
  victim: Person,
  party: readonly Person[],
  severe: boolean,
): void {
  const { tick } = world;
  const ticks = severe
    ? MAX_INJURED_TICKS
    : nextInt(world.rng.expedition, MIN_INJURED_TICKS, MAX_INJURED_TICKS);
  const recovery = Math.max(statOf(content, victim, 'stat.recovery', { tick }), 0);
  // A second wound never shortens the first.
  victim.injuredTicks = Math.max(victim.injuredTicks, Math.ceil((ticks * 100) / (100 + recovery)));
  remember(victim, { tick, code: 'injured', personId: null });
  for (const other of concerned(world, victim, party)) {
    remember(other, { tick, code: 'friend_injured', personId: victim.id });
    countDeed(world, content, other, 'deed.ally_losses');
  }
}

/** The record stays in the world for a day, with the purse, feelings and memories they had. */
function die(
  world: WorldState,
  content: SimContent,
  victim: Person,
  party: readonly Person[],
  report: (entry: DistrictReport) => void,
): void {
  const { tick } = world;
  victim.alive = false;
  victim.injuredTicks = 0;
  victim.lastRefusal = null;
  victim.diedTick = tick;
  victim.lastJobId = appointmentOf(world.appointments, victim.id)?.jobId ?? null;
  remember(victim, { tick, code: 'died', personId: null });
  endAppointment(world, victim.id, 'died', report);
  for (const other of concerned(world, victim, party)) {
    remember(other, { tick, code: 'ally_died', personId: victim.id });
    countDeed(world, content, other, 'deed.ally_losses');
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
