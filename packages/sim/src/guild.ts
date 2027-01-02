import type { DungeonDef, DungeonId, ItemId } from '@exiled-baron/content';
import type { Appointment } from './appointments.ts';
import type { Person } from './minds.ts';
import { personOf } from './office.ts';
import { strengthOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** The most people a bounty can ask for. */
export const MAX_PARTY_SIZE = 4;

/** A reward for an expedition. It leaves the world once it is paid or cancelled. */
export interface Bounty {
  /** Counts up and is never reused. */
  readonly id: number;
  readonly dungeonId: DungeonId;
  /** Coins in escrow: already taken from the treasury, and held here until they are paid or refunded. */
  readonly reward: number;
  /** The party leaves as soon as this many have volunteered. */
  readonly minPartySize: number;
  readonly postedAtTick: number;
  /** Waiting for the party to fill, in ascending ID order. Empty while the party is away. */
  volunteerIds: number[];
}

export type ExpeditionPhase = 'travel' | 'delve';

/** A party that is away for a bounty. How it went is settled when its last tick has passed. */
export interface Expedition {
  readonly bountyId: number;
  readonly dungeonId: DungeonId;
  /** In ascending ID order. */
  readonly partyIds: readonly number[];
  phase: ExpeditionPhase;
  /** In this phase. */
  ticksRemaining: number;
  /** Whether an omen struck the dungeon since they left. */
  omen: boolean;
}

/** Permanent codes. Every expedition ends in exactly one. */
export type ExpeditionOutcome = 'success' | 'retreat' | 'injury' | 'death';

/** News for the host. Not part of the world, so neither saved nor hashed. */
export type ExpeditionReport =
  | {
      readonly type: 'departed';
      readonly tick: number;
      readonly bountyId: number;
      readonly dungeonId: DungeonId;
      readonly partyIds: readonly number[];
    }
  | {
      readonly type: 'returned';
      readonly tick: number;
      readonly bountyId: number;
      readonly dungeonId: DungeonId;
      /** Everyone who set out. */
      readonly partyIds: readonly number[];
      readonly outcome: ExpeditionOutcome;
      /** Who was injured or died. */
      readonly victimId: number | null;
      /** Coins paid out. */
      readonly reward: number;
      readonly loot: Readonly<Record<ItemId, number>>;
    };
export type Report = (report: ExpeditionReport) => void;

/** What anyone can do in a fight. Jobs add their `readiness`. */
export const BASE_READINESS = 10;

/** How well someone fights in a dungeon, or anywhere. An injury halves it. */
export function readinessOf(
  world: WorldState,
  content: SimContent,
  person: Person,
  dungeonId?: DungeonId,
): number {
  const jobId = world.appointments.find(({ personId }) => personId === person.id)?.jobId;
  const fromJob = jobId === undefined ? 0 : (content.jobById.get(jobId)?.readiness ?? 0);
  const readiness = strengthOf(content, person, BASE_READINESS + fromJob, {
    tick: world.tick,
    ...(dungeonId !== undefined && { dungeonId }),
  });
  return person.injuredTicks > 0 ? Math.floor(readiness / 2) : readiness;
}

/** Full pressure doubles the danger. */
export function dangerOf(world: WorldState, { id, dangerRating, maxPressure }: DungeonDef): number {
  const pressure = Math.min(world.dungeonPressure[id] ?? 0, maxPressure);
  return dangerRating + Math.floor((dangerRating * pressure) / maxPressure);
}

export function expeditionFor(world: WorldState, bountyId: number): Expedition | null {
  return world.expeditions.find((expedition) => expedition.bountyId === bountyId) ?? null;
}

export function isAway({ expeditions }: WorldState, personId: number): boolean {
  return expeditions.some(({ partyIds }) => partyIds.includes(personId));
}

/** Moves the reward into escrow. The treasury must hold it. */
export function postBounty(
  world: WorldState,
  { dungeonId, reward, minPartySize }: Pick<Bounty, 'dungeonId' | 'reward' | 'minPartySize'>,
): void {
  world.treasury -= reward;
  world.bounties.push({
    id: world.nextBountyId,
    dungeonId,
    reward,
    minPartySize,
    postedAtTick: world.tick,
    volunteerIds: [],
  });
  world.nextBountyId += 1;
}

/** Refunds the reward. Whoever is waiting or away for it is free again at once. */
export function withdrawBounty(world: WorldState, bounty: Bounty): void {
  callOff(world, bounty.id);
  for (const personId of bounty.volunteerIds) {
    release(personOf(world, personId));
  }
  world.treasury += bounty.reward;
  removeBounty(world, bounty.id);
}

/** Ends an expedition without any outcome. Its bounty is open again. */
export function callOff(world: WorldState, bountyId: number): void {
  for (const personId of expeditionFor(world, bountyId)?.partyIds ?? []) {
    release(personOf(world, personId));
  }
  removeExpedition(world, bountyId);
}

export function removeExpedition({ expeditions }: WorldState, bountyId: number): void {
  const index = expeditions.findIndex((expedition) => expedition.bountyId === bountyId);
  if (index !== -1) {
    expeditions.splice(index, 1);
  }
}

/** The caller must have moved the reward elsewhere. */
export function removeBounty({ bounties, people }: WorldState, bountyId: number): void {
  bounties.splice(
    bounties.findIndex(({ id }) => id === bountyId),
    1,
  );
  for (const person of people) {
    if (person.lastRefusal?.bountyId === bountyId) {
      person.lastRefusal = null;
    }
  }
}

/** Lets someone decide anew what to do. */
export function release(person: Person): void {
  person.activityId = null;
  person.ticksRemaining = 0;
  person.companionId = null;
  person.reasons = [];
}

/** Adds a volunteer. Once there are enough, the party leaves. */
export function volunteer(
  world: WorldState,
  content: SimContent,
  person: Person,
  bounty: Bounty,
  report: Report,
): void {
  const partyIds = [...bounty.volunteerIds, person.id].sort((a, b) => a - b);
  if (partyIds.length < bounty.minPartySize) {
    bounty.volunteerIds = partyIds;
    return;
  }
  const { id: bountyId, dungeonId } = bounty;
  const dungeon = content.dungeonById.get(dungeonId);
  const away = content.activities.find(({ effect }) => effect?.id === 'be_away');
  if (!dungeon || !away) {
    throw new Error(`Nobody can set out for ${dungeonId}`);
  }
  bounty.volunteerIds = [];
  world.expeditions.push({
    bountyId,
    dungeonId,
    partyIds,
    phase: 'travel',
    ticksRemaining: dungeon.travelTicks,
    omen: false,
  });
  for (const personId of partyIds) {
    const member = personOf(world, personId);
    member.activityId = away.id;
    // The expedition counts for them.
    member.ticksRemaining = 0;
  }
  report({ type: 'departed', tick: world.tick, bountyId, dungeonId, partyIds });
}

export function stopWaiting({ bounties }: WorldState, personId: number): void {
  for (const bounty of bounties) {
    bounty.volunteerIds = bounty.volunteerIds.filter((id) => id !== personId);
  }
}

/** Coins in bounties, which neither the treasury nor anyone else holds. */
export function coinsInEscrow({ bounties }: Pick<WorldState, 'bounties'>): number {
  return bounties.reduce((sum, { reward }) => sum + reward, 0);
}

/** Lists every broken rule about bounties, parties and the dead. */
export function findGuildProblems(
  {
    bounties,
    expeditions,
    nextBountyId,
  }: Pick<WorldState, 'bounties' | 'expeditions' | 'nextBountyId'>,
  people: readonly Readonly<Person>[],
  appointments: readonly Readonly<Appointment>[],
): string[] {
  const problems: string[] = [];
  const byId = new Map(people.map((person) => [person.id, person]));
  const busy = new Set<number>();
  const checkParty = (owner: string, ids: readonly number[]): void => {
    ids.forEach((id, index) => {
      if (index > 0 && id <= (ids[index - 1] ?? 0)) {
        problems.push(`${owner} lists person ${id} out of order or twice`);
      } else if (busy.has(id)) {
        problems.push(`person ${id} has joined more than one party`);
      }
      busy.add(id);
      if (!byId.get(id)?.alive) {
        problems.push(`${owner} counts on person ${id}, who is dead or unknown`);
      }
    });
  };

  let previousId = 0;
  for (const { id, minPartySize, volunteerIds } of bounties) {
    if (id <= previousId || id >= nextBountyId) {
      problems.push(`bounty ${id} is out of order, duplicated or not issued yet`);
    }
    previousId = id;
    checkParty(`bounty ${id}`, volunteerIds);
    if (volunteerIds.length >= minPartySize) {
      problems.push(`bounty ${id} has a full party that has not left`);
    }
  }
  const active = new Set<number>();
  for (const { bountyId, dungeonId, partyIds } of expeditions) {
    const bounty = bounties.find(({ id }) => id === bountyId);
    if (!bounty || bounty.dungeonId !== dungeonId) {
      problems.push(`an expedition to ${dungeonId} has no matching bounty ${bountyId}`);
    }
    if (active.has(bountyId)) {
      problems.push(`bounty ${bountyId} has two expeditions`);
    }
    active.add(bountyId);
    if (partyIds.length !== bounty?.minPartySize || bounty.volunteerIds.length > 0) {
      problems.push(`the expedition for bounty ${bountyId} has the wrong party`);
    }
    checkParty(`the expedition for bounty ${bountyId}`, partyIds);
  }
  for (const { personId } of appointments) {
    if (byId.get(personId)?.alive === false) {
      problems.push(`person ${personId} is dead but holds a role`);
    }
  }
  for (const { id, lastRefusal } of people) {
    if (lastRefusal && !bounties.some((bounty) => bounty.id === lastRefusal.bountyId)) {
      problems.push(`person ${id} refused unknown bounty ${lastRefusal.bountyId}`);
    }
  }
  return problems;
}
