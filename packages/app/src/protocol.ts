import type { ActivityId, JobId, NeedId, RoutineId, TraitId } from '@exiled-baron/content';
import type {
  Appointment,
  Command,
  CommandRejection,
  Memory,
  Reason,
  Relationship,
  SaveErrorReason,
  SkippedBackup,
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
  /** The person chosen with `inspect`. */
  readonly inspected: PersonDetail | null;
}

export interface PersonSnapshot {
  readonly id: number;
  /** Null for people beyond the starting cast. */
  readonly name: string | null;
  /** Null only before the first tick. */
  readonly activityId: ActivityId | null;
  /** Null if they hold no role. */
  readonly jobId: JobId | null;
}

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
  /** Coins of their own. */
  readonly purse: number;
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
  | {
      readonly type: 'activityChanged';
      readonly tick: number;
      readonly personId: number;
      readonly from: ActivityId;
      readonly to: ActivityId;
    };

/** Backups and imports start paused. */
export type WorldOrigin = 'new' | 'backup' | 'import';
