import type { ActivityId } from '@exiled-baron/content';
import {
  appointmentOf,
  type Command,
  CommandError,
  type Simulation,
  type SkippedBackup,
  TICKS_PER_SECOND,
} from '@exiled-baron/sim';
import type { Request, Response, SimEvent, Snapshot, WorldOrigin } from '../protocol.ts';
import { inspectPerson } from './inspect.ts';

/** What the running world itself answers. */
export type WorldRequest = Extract<
  Request,
  { type: 'pause' | 'play' | 'command' | 'inspect' | 'requestWorldHash' | 'exportSave' }
>;

export interface SimHostOptions {
  /** Milliseconds from a clock that never runs backwards, such as performance.now(). */
  readonly now: () => number;
  readonly send: (response: Response) => void;
}

/**
 * Runs one world at a time inside the worker. It turns clock readings into elapsed
 * time and answers requests; `wake()` only has to be called often enough.
 */
export class SimHost {
  readonly #now: () => number;
  readonly #send: (response: Response) => void;
  #simulation: Simulation | null = null;
  #lastMs = 0;
  #announcedCommands = 0;
  #inspectedId: number | null = null;

  constructor({ now, send }: SimHostOptions) {
    this.#now = now;
    this.#send = send;
  }

  /** Starts running a world, in place of the current one if there is one. */
  run(simulation: Simulation, origin: WorldOrigin, skipped: readonly SkippedBackup[] = []): void {
    this.#simulation = simulation;
    this.#lastMs = Math.floor(this.#now());
    this.#announcedCommands = 0;
    this.#inspectedId = null;
    const { seed } = simulation.world;
    this.#sendEvent({ type: 'ready', seed, ticksPerSecond: TICKS_PER_SECOND, origin, skipped });
    this.#sendSnapshot(simulation);
  }

  /** Runs nothing until the next `run()`. */
  stop(): void {
    this.#simulation = null;
  }

  receive(request: WorldRequest): void {
    const simulation = this.#simulation;
    if (!simulation) {
      throw new Error(`No world is running, so it cannot take "${request.type}"`);
    }
    switch (request.type) {
      case 'pause':
        // First run what was due until now, so pausing does not lose it.
        this.wake();
        simulation.pause();
        this.#sendSnapshot(simulation);
        break;
      case 'play':
        // First use up the time spent paused, so it is not caught up.
        this.wake();
        simulation.resume();
        this.#sendSnapshot(simulation);
        break;
      case 'command':
        this.#enqueue(simulation, request.command);
        break;
      case 'inspect':
        this.#inspectedId = request.personId;
        this.#sendSnapshot(simulation);
        break;
      case 'requestWorldHash':
        this.#send({ type: 'worldHash', tick: simulation.world.tick, hash: simulation.hash() });
        break;
      case 'exportSave':
        this.#send({
          type: 'saveExported',
          tick: simulation.world.tick,
          save: simulation.exportSave(),
        });
        break;
    }
  }

  /** Runs the ticks that are due. The simulation caps them, so a long gap is dropped. */
  wake(): void {
    const simulation = this.#simulation;
    if (!simulation) {
      return;
    }
    // Rounding the clock rather than each difference keeps fractions from adding up.
    const nowMs = Math.floor(this.#now());
    const elapsedMs = nowMs - this.#lastMs;
    this.#lastMs = nowMs;

    const before = simulation.world.people.map(({ activityId }) => activityId);
    if (simulation.advance(elapsedMs) === 0) {
      return;
    }
    this.#announceCommands(simulation);
    this.#announceActivities(simulation, before);
    this.#sendSnapshot(simulation);
  }

  #enqueue(simulation: Simulation, command: Command): void {
    try {
      simulation.enqueue(command);
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      this.#sendEvent({ type: 'commandRejected', command, reason: error.code });
      return;
    }
    this.#sendSnapshot(simulation);
  }

  #announceCommands(simulation: Simulation): void {
    const taken = simulation.commandLog.slice(this.#announcedCommands);
    this.#announcedCommands += taken.length;
    for (const { tick, command, rejected } of taken) {
      this.#sendEvent(
        rejected
          ? { type: 'commandRejected', command, reason: rejected }
          : { type: 'commandApplied', tick, command },
      );
    }
  }

  /** Compares before and after the wake-up, so two changes within one wake-up count as one. */
  #announceActivities(simulation: Simulation, before: readonly (ActivityId | null)[]): void {
    const { tick, people } = simulation.world;
    people.forEach(({ id: personId, activityId: to }, index) => {
      const from = before[index] ?? null;
      // A first activity is not a change.
      if (from !== null && to !== null && from !== to) {
        this.#sendEvent({ type: 'activityChanged', tick, personId, from, to });
      }
    });
  }

  #sendSnapshot(simulation: Simulation): void {
    const { world } = simulation;
    const { tick, workPriority, people, appointments } = world;
    const snapshot: Snapshot = {
      tick,
      paused: simulation.paused,
      workPriority,
      pendingCommandCount: simulation.pendingCommandCount,
      people: people.map(({ id, name, activityId }) => ({
        id,
        name,
        activityId,
        jobId: appointmentOf(appointments, id)?.jobId ?? null,
      })),
      inspected: this.#inspectedId === null ? null : inspectPerson(world, this.#inspectedId),
    };
    this.#send({ type: 'snapshot', snapshot });
  }

  #sendEvent(event: SimEvent): void {
    this.#send({ type: 'event', event });
  }
}
