import type { ActivityDef } from '@exiled-baron/content';
import { runActivitySystem } from './activity-system.ts';
import { applyCommand, assertValidCommand, type Command, type LoggedCommand } from './commands.ts';
import { hashState } from './hash.ts';
import { createWorld, type WorldOptions, type WorldState } from './world.ts';

export const TICKS_PER_SECOND = 10;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
/** Most ticks one advance() call may run. Any further backlog is dropped, never caught up. */
export const MAX_TICKS_PER_ADVANCE = 10;

/**
 * Runs the world at a fixed timestep. The host passes elapsed time in; nothing
 * here reads a clock. Pause, leftover milliseconds and waiting commands belong
 * to this host-facing shell and are deliberately not part of the hashed world.
 */
export class Simulation {
  readonly #world: WorldState;
  readonly #activities: readonly ActivityDef[];
  readonly #log: LoggedCommand[] = [];
  #pending: Command[] = [];
  #paused = false;
  #leftoverMs = 0;

  constructor(options: WorldOptions) {
    this.#world = createWorld(options);
    // Sorted by permanent ID so the order of entries in content files is irrelevant.
    this.#activities = [...options.content.activities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
  }

  get world(): Readonly<WorldState> {
    return this.#world;
  }

  get paused(): boolean {
    return this.#paused;
  }

  get pendingCommandCount(): number {
    return this.#pending.length;
  }

  /** Every applied command with the tick that applied it. */
  get commandLog(): readonly LoggedCommand[] {
    return this.#log;
  }

  pause(): void {
    this.#paused = true;
  }

  resume(): void {
    this.#paused = false;
  }

  /** Accepts a command at any time, also while paused. The next tick applies it, in order. */
  enqueue(command: Command): void {
    assertValidCommand(command);
    this.#pending.push({ ...command });
  }

  /**
   * Feeds real elapsed time in whole milliseconds and returns how many ticks ran.
   * Time that passes while paused is ignored.
   */
  advance(elapsedMs: number): number {
    if (!Number.isSafeInteger(elapsedMs) || elapsedMs < 0) {
      throw new RangeError(`Elapsed time must be a non-negative integer of ms, got ${elapsedMs}`);
    }
    if (this.#paused) {
      return 0;
    }
    const totalMs = this.#leftoverMs + elapsedMs;
    const dueTicks = Math.floor(totalMs / MS_PER_TICK);
    const ticks = Math.min(dueTicks, MAX_TICKS_PER_ADVANCE);
    this.#leftoverMs = totalMs % MS_PER_TICK;
    for (let i = 0; i < ticks; i++) {
      this.#tick();
    }
    return ticks;
  }

  hash(): string {
    return hashState(this.#world);
  }

  #tick(): void {
    const world = this.#world;
    const commands = this.#pending;
    this.#pending = [];
    for (const command of commands) {
      applyCommand(world, command);
      this.#log.push({ tick: world.tick, command });
    }
    runActivitySystem(world, this.#activities);
    world.tick += 1;
  }
}

/** Rebuilds a run from its options and command log, without pauses. */
export function replay(
  options: WorldOptions,
  log: readonly LoggedCommand[],
  ticks: number,
): Simulation {
  const simulation = new Simulation(options);
  let next = 0;
  for (let tick = 0; tick < ticks; tick++) {
    for (let entry = log[next]; entry?.tick === tick; entry = log[next]) {
      simulation.enqueue(entry.command);
      next += 1;
    }
    simulation.advance(MS_PER_TICK);
  }
  if (next !== log.length) {
    throw new Error(`Replay of ${ticks} ticks used only ${next} of ${log.length} logged commands`);
  }
  return simulation;
}
