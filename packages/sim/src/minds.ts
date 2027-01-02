import type { ActivityId, BuildingId, DungeonId, ItemId, JobId, ModuleId, NeedId, RecipeId, RoutineId, TraitId } from '@exiled-baron/content';
import type { Growth } from './progression.ts';

/** A need at this level is desperate. At 0 it is satisfied. */
export const NEED_MAX = 10_000;
/** Feelings run from minus this to plus this. */
export const FEELING_MAX = 100;
/** From this feeling on, someone is a friend. */
export const FRIENDLY_FEELING = 15;
export const MEMORIES_KEPT = 12;
export const REASONS_KEPT = 3;

/** Permanent codes, in saves and hashes. Never rename or reuse one. */
export const REASON_CODES = [
  /** How loyal they are to their patron, when a bounty is at stake. */
  'allegiance',
  /** What the activity is worth to anyone at any time. */
  'base',
  /** How much the person likes whoever they spend the time with. */
  'company',
  /** How many others are building already. */
  'crowded',
  /** How a party compares with the danger of a dungeon. Above 0 it feels up to it. */
  'danger',
  /** Whether the village lacks the goods that a recipe makes, or has too many. */
  'demand',
  'duty',
  'injured',
  /** Little loyalty speaks for skimming, much loyalty against it. */
  'loyalty',
  /** How much risk their mandate allows. */
  'mandate',
  /** What a recipe's goods are worth, compared with the materials. */
  'margin',
  'need',
  /** What a building or module in the village suggests. */
  'place',
  'recent_ally_death',
  'recent_ally_injury',
  'recent_caught',
  'recent_injury',
  /** Volunteered recently, but no party formed. */
  'recent_no_party',
  'recent_quarrel',
  'recent_retreat',
  'recent_talk',
  'recent_win',
  'reward',
  'routine',
  /** Whether there is plenty of what a recipe uses up, or little. */
  'supply',
  'trait',
  'work_priority',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** One part of the score that decided an activity. Turning it into words is the host's job. */
export interface Reason {
  readonly code: ReasonCode;
  /** The need, trait, job, routine, dungeon, recipe, item, building or module behind it. */
  readonly contentId:
    | NeedId
    | TraitId
    | JobId
    | RoutineId
    | DungeonId
    | RecipeId
    | ItemId
    | BuildingId
    | ModuleId
    | null;
  /** The other person it is about. */
  readonly personId: number | null;
  /** Never 0. Below 0 it spoke against the activity. */
  readonly points: number;
}

/** Permanent codes, under the same rules as REASON_CODES. */
export const MEMORY_CODES = [
  /** Someone of their party, or a friend, died on an expedition. */
  'ally_died',
  'appointed',
  /** Came to live here. Always their first memory. */
  'arrived',
  /** Were injured in a fight that was meant to settle a quarrel with `personId`. */
  'brawl_injury',
  /** Their patron noticed them skimming. */
  'caught_skimming',
  /** Died on an expedition. Always their last memory. */
  'died',
  /** Lost their own job, by order of `personId`. */
  'dismissed',
  'expedition_retreated',
  'expedition_won',
  /** Someone of their party, or a friend, was injured on an expedition. */
  'friend_injured',
  'good_talk',
  /** Were injured themselves. */
  'injured',
  /** Wanted to finish a piece of work, but its materials were no longer there. */
  'materials_gone',
  /** Volunteered for a bounty, but too few others did. */
  'party_not_formed',
  /** Their patron died, so they now answer to the next one up. */
  'patron_died',
  /** Their patron lost their job, so they now answer to the next one up. */
  'patron_lost',
  'quarrel',
  /** Lost their own job because the game no longer has it. `personId` was their patron. */
  'role_ended',
  'skimmed',
  /** Their patron could not pay their wage. */
  'unpaid',
] as const;
export type MemoryCode = (typeof MEMORY_CODES)[number];

export interface Memory {
  readonly tick: number;
  readonly code: MemoryCode;
  /** The other person. Null stands for the player, or for nobody if the code is not about anyone else. */
  readonly personId: number | null;
}

export interface Relationship {
  readonly personId: number;
  /** What the owner feels about them, from -FEELING_MAX to FEELING_MAX. They may feel differently. */
  feeling: number;
}

/** Why someone did not take a bounty when they last could have. */
export interface Refusal {
  readonly tick: number;
  /** The one that appealed to them most. */
  readonly bountyId: number;
  /** What it was worth to them, and what they did instead. */
  readonly points: number;
  readonly chosenPoints: number;
  /** The parts of `points` that counted most, strongest first. */
  reasons: Reason[];
}

export interface Person extends Growth {
  /** Numeric runtime ID, assigned in creation order. */
  readonly id: number;
  /** Null for people beyond the starting cast who were there from the start. */
  readonly name: string | null;
  /** The dead stay in the list for a day, but do nothing any more. Then they are archived. */
  alive: boolean;
  /** Null until the next tick assigns one, and for the dead. */
  activityId: ActivityId | null;
  /** What they are making or taking apart. Null during any other activity. */
  recipeId: RecipeId | null;
  /** 0 while they are on an expedition, which counts for the whole party. */
  ticksRemaining: number;
  /** Who the current activity is shared with. That person may be doing something else. */
  companionId: number | null;
  /** From 0 to NEED_MAX per need. */
  readonly needs: Record<NeedId, number>;
  traits: TraitId[];
  routineId: RoutineId | null;
  /** Why they chose the current activity: the parts that counted most, strongest first. */
  reasons: Reason[];
  /** Oldest first, at most MEMORIES_KEPT. */
  readonly memories: Memory[];
  /** In ascending ID order. Only people they have dealt with. */
  readonly relationships: Relationship[];
  /** Coins of their own, from wages, bounties and skimming. Only taxes take some, and only from the living. */
  purse: number;
  /** Until they have recovered. 0 if they are well. */
  injuredTicks: number;
  /** Null if they never refused one, took one since, or that bounty is gone. */
  lastRefusal: Refusal | null;
  /** When they came to live here, 0 if they were there from the start. Null if nobody knows any more. */
  readonly joinedTick: number | null;
  /** Null while they live. */
  diedTick: number | null;
  /** The job they held when they died. Null for the living. */
  lastJobId: JobId | null;
}

/** Someone healthy who has done nothing yet. */
export function createPerson(
  start: Growth & Pick<Person, 'id' | 'name' | 'needs' | 'traits' | 'routineId' | 'joinedTick'>,
): Person {
  return {
    ...start,
    alive: true,
    activityId: null,
    recipeId: null,
    ticksRemaining: 0,
    companionId: null,
    reasons: [],
    memories: [],
    relationships: [],
    purse: 0,
    injuredTicks: 0,
    lastRefusal: null,
    diedTick: null,
    lastJobId: null,
  };
}

export function remember(person: Person, memory: Memory): void {
  person.memories.push(memory);
  if (person.memories.length > MEMORIES_KEPT) {
    person.memories.shift();
  }
}

export function feelingFor(person: Person, otherId: number): number {
  return person.relationships.find(({ personId }) => personId === otherId)?.feeling ?? 0;
}

export function changeFeeling(person: Person, otherId: number, change: number): void {
  const { relationships } = person;
  let index = relationships.findIndex(({ personId }) => personId >= otherId);
  if (index === -1) {
    index = relationships.length;
  }
  let relationship = relationships[index];
  if (relationship?.personId !== otherId) {
    relationship = { personId: otherId, feeling: 0 };
    relationships.splice(index, 0, relationship);
  }
  relationship.feeling = clamp(relationship.feeling + change, -FEELING_MAX, FEELING_MAX);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Strongest first. Equal ones follow code, content ID and person ID, so the order never varies. */
export function strongestReasons(reasons: readonly Reason[]): Reason[] {
  return reasons
    .filter(({ points }) => points !== 0)
    .sort(
      (a, b) =>
        Math.abs(b.points) - Math.abs(a.points) ||
        compareText(a.code, b.code) ||
        compareText(a.contentId ?? '', b.contentId ?? '') ||
        (a.personId ?? 0) - (b.personId ?? 0),
    )
    .slice(0, REASONS_KEPT);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
