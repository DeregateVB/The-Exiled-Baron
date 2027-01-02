import type { DesignStatus, DungeonId, EventId } from '../types.ts';

/** Permanent IDs, like those in `../types.ts`, which also has those of dungeons and events. */
export type MonsterId = `monster.${string}`;
export type BossId = `boss.${string}`;
export type RareId = `rare.${string}`;
export type StatusId = `status.${string}`;

/** When a status would act. Only names: nothing in the simulation asks for them yet. */
export const STATUS_TRIGGERS = [
  /** In every tick, whatever its bearer does. */
  'each_tick',
  /** Its bearer wants to do something. */
  'before_action',
  /** Its bearer attacks. */
  'on_attack',
  /** Its bearer uses a spell or calls out an order. */
  'on_cast',
  /** Its bearer changes places or runs away. */
  'on_move',
  /** Its bearer is hit. */
  'on_hit_taken',
  /** Its bearer is healed. */
  'on_heal',
  /** Its bearer gets a blessing or other help. */
  'on_aid',
  /** Its bearer is close to someone else. */
  'on_contact',
] as const;
export type StatusTrigger = (typeof STATUS_TRIGGERS)[number];

/** A condition that something can put on someone. What it does, and for how long, is not decided yet. */
export interface StatusHookDef {
  readonly id: StatusId;
  readonly label: string;
  readonly meaning: string;
  readonly trigger: StatusTrigger;
}

export const REGIONS = ['endless_plain', 'forbidden_forest', 'snowy_mountains', 'undercroft'] as const;
export type Region = (typeof REGIONS)[number];

/** `ubiquitous` needs only the right kind of place, `preferred` may spill over, `strict` never leaves. */
export const AFFINITIES = ['ubiquitous', 'preferred', 'strict'] as const;
export type Affinity = (typeof AFFINITIES)[number];

/** Where something is found. */
export interface Habitat {
  /** Null exactly for dungeons, which do not move. */
  readonly affinity: Affinity | null;
  /** Null exactly for what is ubiquitous. */
  readonly region: Region | null;
  /** The kinds of places there. Only words. */
  readonly places: readonly string[];
  /** Where it spills over to. Only words, and only for `preferred`. */
  readonly also: readonly string[];
  /** Only in the Undercroft, counted from the top. Null if it is not bound to any. */
  readonly floors: FloorRange | null;
}

export interface FloorRange {
  readonly from: number;
  /** Null if it goes all the way down. */
  readonly to: number | null;
}

/** The design of something in words, as the simulation never reads it. */
export interface List2Def<Id extends string> {
  readonly id: Id;
  readonly label: string;
  /** From 1 to 999, like a skill. */
  readonly minRank: number;
  readonly status: Exclude<DesignStatus, 'active'>;
  /** What it may put on people. Empty if the design names none. */
  readonly statusIds: readonly StatusId[];
  readonly effect: string;
  /** What happens if it is left alone or goes wrong. */
  readonly failure: string;
  /** What it leaves behind, and what it ties in with. */
  readonly hook: string;
}

export interface ThreatDef<Id extends string> extends List2Def<Id> {
  readonly habitat: Habitat;
}
export type PlannedDungeon = ThreatDef<DungeonId>;
export type MonsterDef = ThreatDef<MonsterId>;
export type BossDef = ThreatDef<BossId>;
export type RareDef = ThreatDef<RareId>;

export interface PlannedEvent extends List2Def<EventId> {
  /** Where it happens, and what it is about. */
  readonly branch: string;
}

/** Kept apart from `ContentPack`, so that neither the simulation nor the page ever holds it. */
export interface List2 {
  readonly statuses: readonly StatusHookDef[];
  readonly dungeons: readonly PlannedDungeon[];
  readonly monsters: readonly MonsterDef[];
  readonly bosses: readonly BossDef[];
  readonly rares: readonly RareDef[];
  readonly events: readonly PlannedEvent[];
}
