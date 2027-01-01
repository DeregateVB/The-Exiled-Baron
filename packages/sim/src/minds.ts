import type { ActivityId, JobId, NeedId, RoutineId, TraitId } from '@exiled-baron/content';

/** A need at this level is desperate. At 0 it is satisfied. */
export const NEED_MAX = 10_000;
/** Feelings run from minus this to plus this. */
export const FEELING_MAX = 100;
export const MEMORIES_KEPT = 12;
export const REASONS_KEPT = 3;

/** Permanent codes, in saves and hashes. Never rename or reuse one. */
export const REASON_CODES = [
  /** What the activity is worth to anyone at any time. */
  'base',
  /** How much the person likes whoever they spend the time with. */
  'company',
  'duty',
  /** Little loyalty speaks for skimming, much loyalty against it. */
  'loyalty',
  /** How much risk their mandate allows. */
  'mandate',
  'need',
  'recent_caught',
  'recent_quarrel',
  'recent_talk',
  'routine',
  'trait',
  'work_priority',
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** One part of the score that decided an activity. Turning it into words is the host's job. */
export interface Reason {
  readonly code: ReasonCode;
  /** The need, trait, job or routine behind it. */
  readonly contentId: NeedId | TraitId | JobId | RoutineId | null;
  /** The other person it is about. */
  readonly personId: number | null;
  /** Never 0. Below 0 it spoke against the activity. */
  readonly points: number;
}

/** Permanent codes, under the same rules as REASON_CODES. */
export const MEMORY_CODES = [
  'appointed',
  /** Their patron noticed them skimming. */
  'caught_skimming',
  /** Lost their own job, by order of `personId`. */
  'dismissed',
  'good_talk',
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
  /** The other person. Null stands for the player. */
  readonly personId: number | null;
}

export interface Relationship {
  readonly personId: number;
  /** What the owner feels about them, from -FEELING_MAX to FEELING_MAX. They may feel differently. */
  feeling: number;
}

export interface Person {
  /** Numeric runtime ID, assigned in creation order. */
  readonly id: number;
  /** Null for people beyond the starting cast. */
  readonly name: string | null;
  /** Null only until the next tick assigns one. */
  activityId: ActivityId | null;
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
  /** Coins of their own, from wages and skimming. Nothing takes them yet. */
  purse: number;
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
