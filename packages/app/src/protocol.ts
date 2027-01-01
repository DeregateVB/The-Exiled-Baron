import type { ActivityId } from '@exiled-baron/content';
import type { Command } from '@exiled-baron/sim';

/**
 * Messages between the page and the simulation worker. Everything here is plain
 * data that postMessage copies, so the page never holds live simulation state.
 */

/** Page to worker. */
export type Request =
  | { readonly type: 'start'; readonly seed: number; readonly population: number }
  | { readonly type: 'pause' }
  | { readonly type: 'play' }
  /** Accepted at any time. While paused it waits, and the first tick after Play applies it. */
  | { readonly type: 'command'; readonly command: Command }
  | { readonly type: 'requestWorldHash' };

/** Worker to page. */
export type Response =
  | { readonly type: 'snapshot'; readonly snapshot: Snapshot }
  | { readonly type: 'event'; readonly event: SimEvent }
  | { readonly type: 'worldHash'; readonly tick: number; readonly hash: string };

/** What the page may show. Sent after every wake-up that ran a tick, and after every request that changes it. */
export interface Snapshot {
  readonly tick: number;
  readonly paused: boolean;
  readonly workPriority: number;
  /** Commands accepted but not applied yet. */
  readonly pendingCommandCount: number;
  readonly people: readonly PersonSnapshot[];
}

export interface PersonSnapshot {
  readonly id: number;
  /** Null only before the first tick. */
  readonly activityId: ActivityId | null;
}

export type SimEvent =
  | { readonly type: 'ready'; readonly seed: number; readonly ticksPerSecond: number }
  | { readonly type: 'commandApplied'; readonly tick: number; readonly command: Command }
  | { readonly type: 'commandRejected'; readonly command: Command; readonly reason: string }
  | {
      readonly type: 'activityChanged';
      readonly tick: number;
      readonly personId: number;
      readonly from: ActivityId;
      readonly to: ActivityId;
    };
