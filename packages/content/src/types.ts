/** Permanent content ID. Never rename or reuse one: saves refer to it. */
export type ActivityId = `activity.${string}`;
/** The IDs below follow the same rules as ActivityId. */
export type ItemId = `item.${string}`;
export type NeedId = `need.${string}`;
export type TraitId = `trait.${string}`;
export type JobId = `job.${string}`;
export type RoutineId = `routine.${string}`;
/** Used only within content. A person in a running world has a numeric ID. */
export type CastId = `cast.${string}`;

/**
 * Points added to an activity's score when someone decides what to do. May be negative.
 * For comparison: a need at its worst is worth 1000 points.
 */
export type ActivityScores = Readonly<Record<ActivityId, number>>;

/** All numbers are integers. Durations are in simulation ticks. */
export interface ActivityDef {
  readonly id: ActivityId;
  readonly label: string;
  readonly minTicks: number;
  readonly maxTicks: number;
  /** Points it always has. */
  readonly baseScore: number;
  /** Extra points when the work priority is at 100; scales down linearly to 0. */
  readonly workPriorityScore: number;
  /** Taken off a need in every tick of this activity, in which the need then does not rise. */
  readonly relief: Readonly<Record<NeedId, number>>;
  /** Can only be done with someone whose activity allows company. */
  readonly needsCompany: boolean;
  readonly allowsCompany: boolean;
}

export interface ItemDef {
  readonly id: ItemId;
  readonly label: string;
}

/** A need runs from 0 (content) to 10,000 (desperate). */
export interface NeedDef {
  readonly id: NeedId;
  readonly label: string;
  readonly risePerTick: number;
}

export interface TraitDef {
  readonly id: TraitId;
  readonly label: string;
  readonly activityScores: ActivityScores;
  /** Added to what this person feels about someone after each talk. May be negative. */
  readonly warmth: number;
}

export interface JobDef {
  readonly id: JobId;
  readonly label: string;
  readonly activityScores: ActivityScores;
}

export interface RoutineDef {
  readonly id: RoutineId;
  readonly label: string;
  /** In order. The first starts at tick 0 of the day, and each lasts until the next one starts. */
  readonly blocks: readonly RoutineBlock[];
}

export interface RoutineBlock {
  readonly startTick: number;
  readonly activityScores: ActivityScores;
}

/** How far a role's authority reaches. Recorded only: nothing acts on it yet. */
export type MandateScope = 'village' | 'crew' | 'self';
export const MANDATE_SCOPES: readonly MandateScope[] = ['village', 'crew', 'self'];

/** Someone who is there when a new world starts. */
export interface CastMember {
  readonly id: CastId;
  readonly name: string;
  readonly traits: readonly TraitId[];
  readonly routineId: RoutineId;
  readonly role: CastRole | null;
}

export interface CastRole {
  readonly jobId: JobId;
  /** Null if the player made the appointment. Otherwise someone earlier in the cast who has a role. */
  readonly appointedBy: CastId | null;
  readonly mandateScope: MandateScope;
}

export interface ContentPack {
  readonly activities: readonly ActivityDef[];
  readonly items: readonly ItemDef[];
  readonly needs: readonly NeedDef[];
  readonly traits: readonly TraitDef[];
  readonly jobs: readonly JobDef[];
  readonly routines: readonly RoutineDef[];
  /** The order matters, unlike in the other lists: the first member becomes person 1. */
  readonly cast: readonly CastMember[];
  readonly ticksPerDay: number;
}
