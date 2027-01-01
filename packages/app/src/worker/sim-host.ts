import type { ActivityId, ContentPack } from '@exiled-baron/content';
import { type Command, Simulation, TICKS_PER_SECOND } from '@exiled-baron/sim';
import type { Request, Response, SimEvent, Snapshot } from '../protocol.ts';

export interface SimHostOptions {
  readonly content: ContentPack;
  /** Milliseconds from a clock that never runs backwards, such as performance.now(). */
  readonly now: () => number;
  readonly send: (response: Response) => void;
}

/**
 * Owns the simulation inside the worker. It turns clock readings into elapsed
 * time and answers requests; `wake()` only has to be called often enough.
 */
export class SimHost {
  readonly #content: ContentPack;
  readonly #now: () => number;
  readonly #send: (response: Response) => void;
  #simulation: Simulation | null = null;
  #lastMs = 0;
  #announcedCommands = 0;

  constructor({ content, now, send }: SimHostOptions) {
    this.#content = content;
    this.#now = now;
    this.#send = send;
  }

  receive(request: Request): void {
    if (request.type === 'start') {
      this.#start(request.seed, request.population);
      return;
    }
    const simulation = this.#simulation;
    if (!simulation) {
      throw new Error(`The simulation has not started, so it cannot take "${request.type}"`);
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
      case 'requestWorldHash':
        this.#send({ type: 'worldHash', tick: simulation.world.tick, hash: simulation.hash() });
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

  #start(seed: number, population: number): void {
    if (this.#simulation) {
      throw new Error('The simulation has already started');
    }
    const simulation = new Simulation({ seed, population, content: this.#content });
    this.#simulation = simulation;
    this.#lastMs = Math.floor(this.#now());
    this.#sendEvent({ type: 'ready', seed, ticksPerSecond: TICKS_PER_SECOND });
    this.#sendSnapshot(simulation);
  }

  #enqueue(simulation: Simulation, command: Command): void {
    try {
      simulation.enqueue(command);
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      this.#sendEvent({ type: 'commandRejected', command, reason: error.message });
      return;
    }
    this.#sendSnapshot(simulation);
  }

  #announceCommands(simulation: Simulation): void {
    const applied = simulation.commandLog.slice(this.#announcedCommands);
    this.#announcedCommands += applied.length;
    for (const { tick, command } of applied) {
      this.#sendEvent({ type: 'commandApplied', tick, command });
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
    const { tick, workPriority, people } = simulation.world;
    const snapshot: Snapshot = {
      tick,
      paused: simulation.paused,
      workPriority,
      pendingCommandCount: simulation.pendingCommandCount,
      people: people.map(({ id, activityId }) => ({ id, activityId })),
    };
    this.#send({ type: 'snapshot', snapshot });
  }

  #sendEvent(event: SimEvent): void {
    this.#send({ type: 'event', event });
  }
}
