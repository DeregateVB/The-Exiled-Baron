import type { ContentPack, ItemId } from '@exiled-baron/content';
import {
  type Command,
  MS_PER_TICK,
  replay,
  type SavedGame,
  Simulation,
  type WorldOptions,
  type WorldState,
} from '@exiled-baron/sim';

const isCount = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/** Lists every rule the world breaks; an empty list means it is sound. */
export function findViolations(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];

  const itemIds = new Set(content.items.map(({ id }) => id));
  for (const [id, quantity] of Object.entries(world.stock)) {
    if (!isCount(quantity)) {
      problems.push(`stock of ${id} is ${quantity}`);
    }
    if (!itemIds.has(id as ItemId)) {
      problems.push(`stock refers to unknown item ${id}`);
    }
  }

  const activityIds = new Set(content.activities.map(({ id }) => id));
  let previousId = 0;
  for (const { id, activityId } of world.people) {
    if (!(id > previousId)) {
      problems.push(`person ID ${id} is out of order or duplicated`);
    }
    previousId = id;
    if (activityId !== null && !activityIds.has(activityId)) {
      problems.push(`person ${id} refers to unknown activity ${activityId}`);
    }
  }

  if (!isCount(world.treasury)) {
    problems.push(`treasury is ${world.treasury}`);
  }
  // Add every new holder of coins to this sum.
  const coinsHeld = world.treasury;
  if (coinsHeld !== world.moneyIssued) {
    problems.push(`${coinsHeld} coins are held but ${world.moneyIssued} were issued`);
  }

  return problems;
}

export interface RunResult {
  /** Tick reached: the full length, or the tick that broke a rule. */
  readonly ticks: number;
  readonly commands: number;
  /** Null when a tick broke a rule, because broken state may not be hashable. */
  readonly hash: string | null;
  readonly problems: readonly string[];
}

type StartSimulation = (source: WorldOptions | SavedGame) => Simulation;

const COMMAND_INTERVAL = 97;

/** A fixed script, so an uninterrupted run and a reloaded one receive the same orders. */
function scriptedCommand(tick: number): Command | null {
  return tick % COMMAND_INTERVAL === 0
    ? { type: 'setWorkPriority', value: (tick * 7) % 101 }
    : null;
}

/** Runs to `endTick`, checking the rules after every tick. Returns the first ones broken. */
function runChecked(simulation: Simulation, content: ContentPack, endTick: number): string[] {
  while (simulation.world.tick < endTick) {
    const command = scriptedCommand(simulation.world.tick);
    if (command) {
      simulation.enqueue(command);
    }
    simulation.advance(MS_PER_TICK);
    const violations = findViolations(simulation.world, content);
    if (violations.length > 0) {
      return violations.map((violation) => `tick ${simulation.world.tick}: ${violation}`);
    }
  }
  return [];
}

/**
 * Runs one world with scripted commands and checks the state rules after every
 * tick. Then checks that a replay of its command log, and a copy saved and
 * reloaded halfway with a command still waiting, both end in the same hash.
 */
export function checkRun(
  options: WorldOptions,
  ticks: number,
  start: StartSimulation = (source) => new Simulation(source),
): RunResult {
  if (!Number.isSafeInteger(ticks) || ticks < 2) {
    throw new RangeError(`A checked run needs at least 2 ticks, got ${ticks}`);
  }
  const { content } = options;
  const halfway = Math.floor(ticks / 2);
  const original = start(options);

  const result = (problems: readonly string[], hash: string | null): RunResult => ({
    ticks: original.world.tick,
    commands: original.commandLog.length,
    hash,
    problems,
  });

  const earlyProblems = runChecked(original, content, halfway);
  if (earlyProblems.length > 0) {
    return result(earlyProblems, null);
  }
  original.pause();
  original.enqueue({ type: 'setWorkPriority', value: 64 });
  const save = original.exportSave();
  original.resume();
  const lateProblems = runChecked(original, content, ticks);
  if (lateProblems.length > 0) {
    return result(lateProblems, null);
  }

  const problems: string[] = [];
  const compare = (name: string, actual: Simulation, expected: Simulation): void => {
    if (actual.hash() !== expected.hash()) {
      problems.push(`${name}: hash ${actual.hash()} differs from ${expected.hash()}`);
    }
  };

  compare('replay from the start', replay(options, original.commandLog, ticks), original);

  const reloaded = start({ save, content });
  const reloadName = `save and reload at tick ${halfway}`;
  if (reloaded.exportSave() !== save) {
    problems.push(`${reloadName}: saving again gives different text`);
  }
  reloaded.resume();
  const reloadedProblems = runChecked(reloaded, content, ticks);
  if (reloadedProblems.length > 0) {
    problems.push(...reloadedProblems.map((problem) => `${reloadName}: ${problem}`));
    return result(problems, original.hash());
  }
  compare(reloadName, reloaded, original);
  compare(
    `replay from the save at tick ${halfway}`,
    replay({ save, content }, reloaded.commandLog, ticks),
    reloaded,
  );
  return result(problems, original.hash());
}
