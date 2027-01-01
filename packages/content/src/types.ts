/** Permanent content ID. Never rename or reuse one: saves refer to it. */
export type ActivityId = `activity.${string}`;
/** The IDs below follow the same rules as ActivityId. */
export type ItemId = `item.${string}`;
export type NeedId = `need.${string}`;
export type TraitId = `trait.${string}`;
export type JobId = `job.${string}`;
export type RoutineId = `routine.${string}`;
export type DungeonId = `dungeon.${string}`;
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
  /** Points while the person is injured. May be negative. */
  readonly injuredScore: number;
  /** Taken off a need in every tick of this activity, in which the need then does not rise. */
  readonly relief: Readonly<Record<NeedId, number>>;
  /** Can only be done with someone whose activity allows company. */
  readonly needsCompany: boolean;
  readonly allowsCompany: boolean;
  /** What finishing it does, apart from relief and talks. */
  readonly effect: ActivityEffect | null;
}

/** The IDs are effect primitives from `effect_primitives_registry.md`. */
export type ActivityEffect =
  /** New coins for the treasury. */
  | { readonly id: 'mint_coins'; readonly coins: number }
  /** The companion gets the job that the person's own job may give. Only offered to people who may appoint. */
  | { readonly id: 'appoint_helper' }
  /** Moves up to this many coins from the treasury to the person. Only offered within a mandate's budget. */
  | { readonly id: 'skim_coins'; readonly coins: number }
  /** Volunteers for a bounty. Offered once per open bounty; finishing it means that no party formed. */
  | { readonly id: 'join_party' }
  /** What a party does while it is away. Nobody chooses it; it starts when a party is complete. */
  | { readonly id: 'be_away' };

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
  /** Added to how well its holder fights. */
  readonly readiness: number;
  /** Coins per day, paid out of the budget of the patron who gave the job. */
  readonly dailyWage: number;
  /** The job its holder may give to others. Null if none. */
  readonly appoints: JobId | null;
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

/** A place that parties go to for a bounty. */
export interface DungeonDef {
  readonly id: DungeonId;
  readonly label: string;
  /** On a scale of 1 to 999, like the strength of a party. */
  readonly dangerRating: number;
  /** Pressure runs from 0 to this. At this level the place is twice as dangerous. */
  readonly maxPressure: number;
  /** Ticks in which the pressure rises by 1. */
  readonly pressureRiseTicks: number;
  /** Taken off the pressure by a successful expedition. */
  readonly pressureRelief: number;
  /** There, before the party delves. */
  readonly travelTicks: number;
  readonly minDelveTicks: number;
  readonly maxDelveTicks: number;
  /** Each member of a successful party brings home one entry. */
  readonly lootTable: readonly LootEntry[];
}

export interface LootEntry {
  readonly itemId: ItemId;
  readonly minQty: number;
  readonly maxQty: number;
  /** How likely the entry is, compared with the others. */
  readonly weight: number;
}

/** How far a role's authority reaches. With `self` it covers no one else, so they appoint nobody. */
export type MandateScope = 'village' | 'crew' | 'self';
export const MANDATE_SCOPES: readonly MandateScope[] = ['village', 'crew', 'self'];

/** 0 is cautious, 1 balanced, 2 bold. */
export type RiskTolerance = 0 | 1 | 2;
export const RISK_TOLERANCES: readonly RiskTolerance[] = [0, 1, 2];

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
  /** Coins per day. */
  readonly budgetCap: number;
  readonly riskTolerance: RiskTolerance;
}

export interface ContentPack {
  readonly activities: readonly ActivityDef[];
  readonly items: readonly ItemDef[];
  readonly needs: readonly NeedDef[];
  readonly traits: readonly TraitDef[];
  readonly jobs: readonly JobDef[];
  readonly routines: readonly RoutineDef[];
  readonly dungeons: readonly DungeonDef[];
  /** The order matters, unlike in the other lists: the first member becomes person 1. */
  readonly cast: readonly CastMember[];
  readonly ticksPerDay: number;
}
