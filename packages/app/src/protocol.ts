import type {
  ActivityId,
  BuildingId,
  DungeonId,
  GiftId,
  ItemId,
  JobId,
  ModuleId,
  NeedId,
  PerkId,
  RecipeId,
  RoutineId,
  SkillId,
  StatId,
  TierId,
  TraitId,
  ZoneId,
} from '@exiled-baron/content';
import type {
  Appointment,
  ArchivedPerson,
  CaravanVisit,
  Command,
  CommandRejection,
  CraftOption,
  DistrictReport,
  EconomyReport,
  EventReport,
  ExpeditionPhase,
  ExpeditionReport,
  Memory,
  Milestone,
  ProjectKind,
  Progress,
  Reason,
  Refusal,
  Relationship,
  SaveErrorReason,
  SkippedBackup,
  WorksOption,
} from '@exiled-baron/sim';

/**
 * Messages between the page and the simulation worker. Everything here is plain
 * data that postMessage copies, so the page never holds live simulation state.
 */

/** Page to worker. */
export type Request =
  /** Continues from the newest backup. The seed and population are for a new world if there is none. */
  | { readonly type: 'start'; readonly seed: number; readonly population: number }
  | { readonly type: 'pause' }
  | { readonly type: 'play' }
  /** Accepted at any time. While paused it waits, and the first tick after Play applies it. */
  | { readonly type: 'command'; readonly command: Command }
  /** Adds this person's details to every snapshot from now on. Null ends that, and so does a new world. */
  | { readonly type: 'inspect'; readonly personId: number | null }
  | { readonly type: 'requestWorldHash' }
  /** The page is no longer visible and may be about to close. */
  | { readonly type: 'pageHidden' }
  | { readonly type: 'exportSave' }
  /** Replaces the world, after backing it up. */
  | { readonly type: 'importSave'; readonly save: string }
  /** Answers `blocked` with `openElsewhere`. */
  | { readonly type: 'takeOver' }
  /** Answers `blocked` with `noLoadableBackup`. */
  | { readonly type: 'startNewWorld' };

/** Worker to page. */
export type Response =
  | { readonly type: 'snapshot'; readonly snapshot: Snapshot }
  /** For a world that starts and whenever something was added, always right before a snapshot. */
  | { readonly type: 'history'; readonly history: History }
  | { readonly type: 'event'; readonly event: SimEvent }
  | { readonly type: 'worldHash'; readonly tick: number; readonly hash: string }
  /** No world runs here until the player decides or the reason goes away. `ready` ends it. */
  | { readonly type: 'blocked'; readonly reason: BlockedReason }
  | { readonly type: 'saving'; readonly status: SavingStatus }
  | { readonly type: 'saveExported'; readonly tick: number; readonly save: string }
  /** The world that was running goes on unchanged. */
  | { readonly type: 'importRejected'; readonly reason: ImportRejection };

export type BlockedReason =
  | { readonly type: 'openElsewhere' }
  /** There are backups, but none can be loaded. Nothing is written until the player decides. */
  | { readonly type: 'noLoadableBackup'; readonly skipped: readonly SkippedBackup[] };

export type SavingStatus =
  | { readonly state: 'saved'; readonly tick: number }
  /** The last backup could not be written. Earlier ones are still there, and it is tried again. */
  | { readonly state: 'failed'; readonly message: string }
  /** Nothing is saved during this visit. */
  | { readonly state: 'unavailable'; readonly message: string };

export type ImportRejection = SaveErrorReason | 'backup-failed';

/** What the page may show. Sent after every wake-up that ran a tick, and after every request that changes it. */
export interface Snapshot {
  readonly tick: number;
  readonly paused: boolean;
  readonly workPriority: number;
  /** Commands accepted but not applied yet. */
  readonly pendingCommandCount: number;
  readonly people: readonly PersonSnapshot[];
  /** Coins the barony can spend. Those in bounties are not among them. */
  readonly treasury: number;
  readonly stock: Readonly<Record<ItemId, number>>;
  readonly dungeonPressure: Readonly<Record<DungeonId, number>>;
  /** Open and active ones, oldest first. */
  readonly bounties: readonly BountySnapshot[];
  readonly market: MarketSnapshot;
  readonly village: VillageSnapshot;
  /** The person chosen with `inspect`. */
  readonly inspected: PersonDetail | null;
}

export interface MarketSnapshot {
  /** Coins per unit. */
  readonly prices: Readonly<Record<ItemId, number>>;
  /** Earlier prices, oldest first. */
  readonly history: Readonly<Record<ItemId, readonly number[]>>;
  readonly nextCaravanTick: number;
  /** Null before the first one. */
  readonly lastVisit: CaravanVisit | null;
}

export interface VillageSnapshot {
  readonly tierId: TierId;
  /** People alive. */
  readonly population: number;
  readonly beds: number;
  /** Finished ones. */
  readonly buildings: number;
  readonly averageHazard: number;
  readonly plots: readonly PlotSnapshot[];
  /** In the order in which they are built. */
  readonly projects: readonly ProjectSnapshot[];
}

export interface PlotSnapshot {
  readonly id: number;
  /** Column and row, from 0. */
  readonly x: number;
  readonly y: number;
  readonly zoneId: ZoneId | null;
  readonly buildingId: BuildingId | null;
  readonly level: number;
  readonly moduleIds: readonly ModuleId[];
  /** From 0 to 100. */
  readonly wear: number;
  /** Coins per day, with its modules. */
  readonly upkeep: number;
  /** What could be done to the building, and who could take charge. */
  readonly works: readonly WorksOption[];
  /** The plots that a road or river leads to. */
  readonly roadTo: readonly number[];
  readonly riverTo: readonly number[];
  /** From 0 to 100. */
  readonly landValue: number;
  readonly noise: number;
  readonly hazard: number;
}

export interface ProjectSnapshot {
  readonly plotId: number;
  readonly kind: ProjectKind;
  readonly buildingId: BuildingId;
  readonly moduleId: ModuleId | null;
  /** What a new module takes the place of, or null. */
  readonly replacesId: ModuleId | null;
  /** Who is in charge. Null for a new building. */
  readonly overseerId: number | null;
  readonly workDone: number;
  readonly workTicks: number;
}

export interface BountySnapshot {
  readonly id: number;
  readonly dungeonId: DungeonId;
  /** Coins in escrow. */
  readonly reward: number;
  readonly minPartySize: number;
  /** Who is waiting for the party to fill, or who is away. */
  readonly partyIds: readonly number[];
  /** Null while no party is away. */
  readonly expedition: { readonly phase: ExpeditionPhase; readonly ticksRemaining: number } | null;
}

export interface PersonSnapshot {
  readonly id: number;
  /** Null for people beyond the starting cast who were there from the start. */
  readonly name: string | null;
  readonly alive: boolean;
  readonly injured: boolean;
  /** Null before the first tick, and for the dead. */
  readonly activityId: ActivityId | null;
  /** What they are making or taking apart. */
  readonly recipeId: RecipeId | null;
  /** Null if they hold no role. */
  readonly jobId: JobId | null;
}

/** Apart from the snapshots, because it is large and rarely changes. */
export interface History {
  /** Oldest first. */
  readonly chronicle: readonly Milestone[];
  /** In the order in which they were archived. */
  readonly archive: readonly DepartedPerson[];
}

/** Without their gift, because nobody may ever have found out about it. */
export type DepartedPerson = Omit<ArchivedPerson, 'giftId'>;

/** IDs, codes and points only. The page finds the words. */
export interface PersonDetail {
  readonly id: number;
  readonly companionId: number | null;
  readonly needs: Readonly<Record<NeedId, number>>;
  readonly traits: readonly TraitId[];
  readonly routineId: RoutineId | null;
  /** Why they chose their current activity, strongest first. */
  readonly reasons: readonly Reason[];
  /** Oldest first. */
  readonly memories: readonly Memory[];
  readonly relationships: readonly Readonly<Relationship>[];
  /** When they came. Null if nobody knows any more. */
  readonly joinedTick: number | null;
  /** `xpCost` is what the next point takes. */
  readonly level: Readonly<Progress> & { readonly xpCost: number };
  /** From 1 to 999. How far they can still get stays hidden. */
  readonly stats: Readonly<Record<StatId, number>>;
  readonly skills: Readonly<Record<SkillId, number>>;
  /** What follows from all of that at this moment. */
  readonly derivedStats: Readonly<Record<StatId, number>>;
  /** Null also for a gift that nobody knows about yet. */
  readonly giftId: GiftId | null;
  /** In the order in which they were earned. */
  readonly perkIds: readonly PerkId[];
  /** Coins of their own. */
  readonly purse: number;
  /** Until they have recovered. */
  readonly injuredTicks: number;
  /** Why they did not take a bounty when they last could have. */
  readonly lastRefusal: Readonly<Refusal> | null;
  /** Every recipe, and what keeps them from it now. Empty for the dead. */
  readonly crafting: readonly CraftOption[];
  readonly appointment: Readonly<Appointment> | null;
  /** From their own patron up to the one the player appointed. */
  readonly patrons: readonly Readonly<Appointment>[];
  readonly appointeeIds: readonly number[];
}

export type SimEvent =
  /** A world starts, possibly in place of an earlier one. */
  | {
      readonly type: 'ready';
      readonly seed: number;
      readonly ticksPerSecond: number;
      readonly origin: WorldOrigin;
      /** Newer backups that could not be loaded. */
      readonly skipped: readonly SkippedBackup[];
    }
  | { readonly type: 'commandApplied'; readonly tick: number; readonly command: Command }
  | { readonly type: 'commandRejected'; readonly command: Command; readonly reason: CommandRejection }
  /** A party left or came home. */
  | { readonly type: 'expedition'; readonly report: ExpeditionReport }
  /** Someone finished or failed a recipe, or the caravan came. */
  | { readonly type: 'economy'; readonly report: EconomyReport }
  /** A building is finished, the tier changed, or something happened to the village. */
  | { readonly type: 'district'; readonly report: DistrictReport | EventReport }
  | {
      readonly type: 'activityChanged';
      readonly tick: number;
      readonly personId: number;
      readonly from: ActivityId;
      readonly to: ActivityId;
    };

/** Backups and imports start paused. */
export type WorldOrigin = 'new' | 'backup' | 'import';
