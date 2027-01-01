import { describe, expect, it } from 'vitest';
import { hashState } from '../src/hash.ts';
import { MS_PER_TICK, replay, Simulation } from '../src/index.ts';
import { fixtureContent, options, runTicks } from './fixture.ts';

const TOTAL_TICKS = 2000;

/**
 * Reference for the scripted run below. It must only change when simulation
 * behaviour or the state shape changes on purpose; update it in that same commit.
 */
const REFERENCE_HASH = 'cf9c6546cf32edce';

/** The reference before money and stock joined the state (Batch 1). */
const BATCH_1_REFERENCE_HASH = '33e74d067d548f87';

/** Two commands are queued while running and three while paused, two of those in one pause. */
function scriptedRun(overrides: Partial<typeof options> = {}): Simulation {
  const simulation = new Simulation({ ...options, ...overrides });
  runTicks(simulation, 100);
  simulation.enqueue({ type: 'setWorkPriority', value: 90 });
  runTicks(simulation, 400);

  simulation.pause();
  simulation.enqueue({ type: 'setWorkPriority', value: 100 });
  simulation.advance(700);
  simulation.enqueue({ type: 'setWorkPriority', value: 10 });
  simulation.resume();
  runTicks(simulation, 500);

  simulation.enqueue({ type: 'setWorkPriority', value: 75 });
  runTicks(simulation, 250);
  simulation.pause();
  simulation.enqueue({ type: 'setWorkPriority', value: 0 });
  simulation.resume();
  runTicks(simulation, TOTAL_TICKS - simulation.world.tick);
  return simulation;
}

describe('determinism', () => {
  it('gives the same hash for the same seed and commands', () => {
    expect(scriptedRun().hash()).toBe(scriptedRun().hash());
  });

  it('matches the stored reference hash', () => {
    const simulation = scriptedRun();
    expect(simulation.world.tick).toBe(TOTAL_TICKS);
    expect(simulation.hash()).toBe(REFERENCE_HASH);
  });

  it('behaves exactly as it did before money and stock were added', () => {
    const { treasury, moneyIssued, stock, ...batch1State } = scriptedRun().world;
    expect({ treasury, moneyIssued, stock }).toEqual({ treasury: 0, moneyIssued: 0, stock: {} });
    expect(hashState(batch1State)).toBe(BATCH_1_REFERENCE_HASH);
  });

  it('gives a different hash for a different seed', () => {
    const other = scriptedRun({ seed: options.seed + 1 });
    // The seed is part of the state, so compare what people actually did as well.
    expect(other.hash()).not.toBe(scriptedRun().hash());
    expect(other.world.people).not.toEqual(scriptedRun().world.people);
  });

  it('does not depend on how elapsed time is split into frames', () => {
    const steady = new Simulation(options);
    runTicks(steady, 600);

    const uneven = new Simulation(options);
    const frames = [16, 17, 3, 250, 0, 99, 101, 514];
    let remainingMs = 600 * MS_PER_TICK;
    for (let i = 0; remainingMs > 0; i++) {
      const frame = Math.min(frames[i % frames.length] ?? 0, remainingMs);
      uneven.advance(frame);
      remainingMs -= frame;
    }

    expect(uneven.world.tick).toBe(600);
    expect(uneven.hash()).toBe(steady.hash());
  });

  it('does not depend on the order of entries in content', () => {
    const shuffled = { ...fixtureContent, activities: [...fixtureContent.activities].reverse() };
    expect(scriptedRun({ content: shuffled }).hash()).toBe(scriptedRun().hash());
  });

  it('pausing without commands changes nothing', () => {
    const plain = new Simulation(options);
    runTicks(plain, 300);

    const paused = new Simulation(options);
    runTicks(paused, 120);
    paused.pause();
    expect(paused.advance(60_000)).toBe(0);
    paused.resume();
    runTicks(paused, 180);

    expect(paused.hash()).toBe(plain.hash());
  });
});

describe('commands queued while paused', () => {
  it('wait without touching the world, then apply in order on the first tick after resuming', () => {
    const simulation = new Simulation(options);
    runTicks(simulation, 50);
    simulation.pause();
    const hashAtPause = simulation.hash();

    simulation.enqueue({ type: 'setWorkPriority', value: 100 });
    simulation.enqueue({ type: 'setWorkPriority', value: 20 });
    simulation.advance(5000);
    expect(simulation.hash()).toBe(hashAtPause);
    expect(simulation.pendingCommandCount).toBe(2);
    expect(simulation.commandLog).toEqual([]);

    simulation.resume();
    expect(simulation.pendingCommandCount).toBe(2);
    simulation.advance(MS_PER_TICK);
    expect(simulation.pendingCommandCount).toBe(0);
    expect(simulation.world.workPriority).toBe(20);
    expect(simulation.commandLog).toEqual([
      { tick: 50, command: { type: 'setWorkPriority', value: 100 } },
      { tick: 50, command: { type: 'setWorkPriority', value: 20 } },
    ]);
  });

  it('give the same result as the same commands sent at that tick without pausing', () => {
    const run = (pauseFirst: boolean): Simulation => {
      const simulation = new Simulation(options);
      runTicks(simulation, 200);
      if (pauseFirst) {
        simulation.pause();
      }
      simulation.enqueue({ type: 'setWorkPriority', value: 100 });
      simulation.resume();
      runTicks(simulation, 800);
      return simulation;
    };
    expect(run(true).hash()).toBe(run(false).hash());

    // Guard against a vacuous pass: the command must change what people do.
    const withoutCommand = new Simulation(options);
    runTicks(withoutCommand, 1000);
    expect(run(true).world.people).not.toEqual(withoutCommand.world.people);
  });

  it('replay from the command log to the same hash', () => {
    const original = scriptedRun();
    expect(original.commandLog.map(({ tick, command }) => [tick, command.value])).toEqual([
      [100, 90],
      [500, 100],
      [500, 10],
      [1000, 75],
      [1250, 0],
    ]);

    const replayed = replay(options, original.commandLog, TOTAL_TICKS);
    expect(replayed.hash()).toBe(original.hash());
    expect(replayed.commandLog).toEqual(original.commandLog);
  });

  it('change the replayed result when they are left out of the log', () => {
    const original = scriptedRun();
    const withoutPausedCommands = original.commandLog.filter(({ tick }) => tick !== 500);
    const replayed = replay(options, withoutPausedCommands, TOTAL_TICKS);
    expect(replayed.world.people).not.toEqual(original.world.people);
  });
});
