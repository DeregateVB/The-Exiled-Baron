import type { ContentPack, Heat, StatId } from '@exiled-baron/content';
import { runArchive } from './archive.ts';
import {
  applyCommand,
  checkCommand,
  type Command,
  type LoggedCommand,
} from './commands.ts';
import { craftBlock, type CraftOption, type EconomyReport } from './crafting.ts';
import { runConstruction } from './construction.ts';
import { type DistrictReport, heatOfPlots, type Plot, type VillageStats, villageStats } from './district.ts';
import { runExpeditions } from './expedition-system.ts';
import { type ExpeditionReport, readinessOf } from './guild.ts';
import { hashState } from './hash.ts';
import { runMarket } from './market-system.ts';
import { runMindSystem } from './mind-system.ts';
import { runNeedsSystem } from './needs-system.ts';
import { personOf } from './office.ts';
import { statOf, xpCost } from './progression.ts';
import { runPayday } from './payday-system.ts';
import { decodeSave, dropRemovedContent, encodeSave, type SaveRepair } from './save.ts';
import { type EventReport, runSettlement } from './settlement-system.ts';
import { arrangeContent, type SimContent } from './sim-content.ts';
import { runUpkeep, upkeepOf } from './upkeep.ts';
import { checkWorks, listWorks, type WorksCheck, type WorksOption, type WorksOrder } from './works.ts';
import { createWorld, type WorldOptions, type WorldState } from './world.ts';

export const TICKS_PER_SECOND = 10;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
/** Most ticks one advance() call may run. Any further backlog is dropped, never caught up. */
export const MAX_TICKS_PER_ADVANCE = 10;

/** Save text, together with the content to run it against. */
export interface SavedGame {
  readonly save: string;
  readonly content: ContentPack;
}

/**
 * Runs the world at a fixed timestep. The host passes elapsed time in; nothing
 * here reads a clock. Pause, leftover milliseconds and waiting commands belong
 * to this host-facing shell and are deliberately not part of the hashed world.
 */
export class Simulation {
  readonly #world: WorldState;
  readonly #content: SimContent;
  readonly #log: LoggedCommand[] = [];
  readonly #reports: ExpeditionReport[] = [];
  readonly #economyReports: EconomyReport[] = [];
  readonly #districtReports: (DistrictReport | EventReport)[] = [];
  #pending: Command[];
  #paused: boolean;
  #leftoverMs = 0;

  /** What loading had to drop because content no longer has it. Empty for a new world. */
  readonly repairs: readonly SaveRepair[];

  /** Starts a new world, or continues a save. A loaded game starts paused. */
  constructor(source: WorldOptions | SavedGame) {
    if ('save' in source) {
      const { world, pendingCommands } = decodeSave(source.save);
      this.repairs = dropRemovedContent(world, source.content);
      this.#world = world;
      this.#pending = [...pendingCommands];
      this.#paused = true;
    } else {
      this.repairs = [];
      this.#world = createWorld(source);
      this.#pending = [];
      this.#paused = false;
    }
    this.#content = arrangeContent(source.content);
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

  /** Every command taken since this simulation started or was loaded, with its tick. */
  get commandLog(): readonly LoggedCommand[] {
    return this.#log;
  }

  /** Every departure and return since this simulation started or was loaded. For the host only. */
  get expeditionReports(): readonly ExpeditionReport[] {
    return this.#reports;
  }

  /** Every finished or failed piece of work and caravan visit, under the same rules. */
  get economyReports(): readonly EconomyReport[] {
    return this.#economyReports;
  }

  /** Everything about buildings, the tier and events, under the same rules. */
  get districtReports(): readonly (DistrictReport | EventReport)[] {
    return this.#districtReports;
  }

  /** How valuable, noisy and dangerous each plot is, in the order of the plots. For the host only. */
  plotHeat(): Heat[] {
    return heatOfPlots(this.#world, this.#content);
  }

  /** What the tier and newcomers depend on. For the host only. */
  villageStats(): VillageStats {
    return villageStats(this.#world, this.#content);
  }

  /** Coins that each building takes per day, in the order of the plots. For the host only. */
  plotUpkeep(): number[] {
    return this.#world.plots.map((plot) => upkeepOf(plot, this.#content));
  }

  /** What could be done to the building on a plot, and by whom. For the host only. */
  worksOptions(plot: Plot): WorksOption[] {
    return listWorks(this.#world, this.#content, plot);
  }

  /** Whether an upgrade or module could be ordered now, and why not. For the host only. */
  checkWorks(order: WorksOrder): WorksCheck {
    return checkWorks(this.#world, this.#content, order);
  }

  /** Which recipes this person could start now, and why not the others. For the host only. */
  craftOptions(personId: number): CraftOption[] {
    const person = personOf(this.#world, personId);
    return this.#content.recipes.map((recipe) => ({
      recipeId: recipe.id,
      blockedBy: craftBlock(this.#world, this.#content, person, recipe),
    }));
  }

  /** What follows from someone's stats, skills, traits, gift and perks. For the host only. */
  derivedStats(personId: number): Record<StatId, number> {
    const person = personOf(this.#world, personId);
    const context = { tick: this.#world.tick };
    const stats: Record<StatId, number> = {};
    for (const id of this.#content.derivedStatById.keys()) {
      stats[id] = statOf(this.#content, person, id, context);
    }
    // Readiness builds on the job, so the guild works it out.
    if (this.#content.derivedStatById.has('stat.readiness')) {
      stats['stat.readiness'] = readinessOf(this.#world, this.#content, person);
    }
    return stats;
  }

  /** Experience that it takes from this value to the next. For the host only. */
  xpCost(value: number): number {
    return xpCost(this.#content, value);
  }

  pause(): void {
    this.#paused = true;
  }

  resume(): void {
    this.#paused = false;
  }

  /**
   * Accepts a command at any time, also while paused. The next tick applies it, in order.
   * Throws CommandError if it could never apply. One that only turns out impossible on
   * its tick does nothing, and the log says why.
   */
  enqueue(command: Command): void {
    this.#pending.push(checkCommand(this.#world, this.#content, command));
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

  /**
   * Canonical JSON text holding the world and its waiting commands. Load it with
   * `new Simulation({ save, content })`. Leftover milliseconds are not saved.
   */
  exportSave(): string {
    return encodeSave({ world: this.#world, pendingCommands: this.#pending });
  }

  hash(): string {
    return hashState(this.#world);
  }

  #tick(): void {
    const world = this.#world;
    const reportDistrict = (entry: DistrictReport | EventReport): void => {
      this.#districtReports.push(entry);
    };
    const commands = this.#pending;
    this.#pending = [];
    for (const command of commands) {
      const rejected = applyCommand(world, this.#content, command, reportDistrict);
      this.#log.push({ tick: world.tick, command, ...(rejected && { rejected }) });
    }
    const report = (entry: ExpeditionReport): void => {
      this.#reports.push(entry);
    };
    const reportEconomy = (entry: EconomyReport): void => {
      this.#economyReports.push(entry);
    };
    runPayday(world, this.#content);
    runUpkeep(world, this.#content, reportDistrict);
    runNeedsSystem(world, this.#content);
    runExpeditions(world, this.#content, report, reportDistrict);
    runConstruction(world, this.#content, reportDistrict);
    runMindSystem(world, this.#content, report, reportEconomy);
    runMarket(world, this.#content, reportEconomy);
    runSettlement(world, this.#content, reportDistrict);
    runArchive(world, this.#content);
    world.tick += 1;
  }
}

/** Rebuilds a run up to `endTick` from where it started and its command log, without pauses. */
export function replay(
  source: WorldOptions | SavedGame,
  log: readonly LoggedCommand[],
  endTick: number,
): Simulation {
  const simulation = new Simulation(source);
  simulation.resume();
  const startTick = simulation.world.tick;
  // Commands waiting in a save are also the first entries of the log that followed it.
  let next = startTick < endTick ? simulation.pendingCommandCount : 0;
  for (let tick = startTick; tick < endTick; tick++) {
    for (let entry = log[next]; entry?.tick === tick; entry = log[next]) {
      simulation.enqueue(entry.command);
      next += 1;
    }
    simulation.advance(MS_PER_TICK);
  }
  if (next !== log.length) {
    throw new Error(`Replay to tick ${endTick} used ${next} of ${log.length} logged commands`);
  }
  return simulation;
}
