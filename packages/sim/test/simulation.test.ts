import { describe, expect, it } from 'vitest';
import { MAX_TICKS_PER_ADVANCE, replay, Simulation, TICKS_PER_SECOND } from '../src/index.ts';
import { options } from './fixture.ts';

describe('fixed timestep', () => {
  it('runs 10 ticks per second and carries leftover milliseconds', () => {
    const simulation = new Simulation(options);
    expect(TICKS_PER_SECOND).toBe(10);
    expect(simulation.advance(1000)).toBe(10);
    expect(simulation.advance(99)).toBe(0);
    expect(simulation.advance(1)).toBe(1);
  });

  it('drops a long backlog instead of catching up', () => {
    const simulation = new Simulation(options);
    expect(simulation.advance(8 * 60 * 60 * 1000)).toBe(MAX_TICKS_PER_ADVANCE);
    expect(simulation.advance(0)).toBe(0);
    expect(simulation.world.tick).toBe(MAX_TICKS_PER_ADVANCE);
  });

  it('runs no ticks while paused and does not owe them afterwards', () => {
    const simulation = new Simulation(options);
    simulation.advance(150);
    simulation.pause();
    expect(simulation.advance(900)).toBe(0);
    simulation.resume();
    expect(simulation.advance(0)).toBe(0);
    expect(simulation.advance(50)).toBe(1);
  });

  it.each([-1, 16.7, Number.NaN])('rejects %s as elapsed time', (elapsedMs) => {
    expect(() => new Simulation(options).advance(elapsedMs)).toThrow(RangeError);
  });
});

describe('inputs', () => {
  it.each([-1, 101, 50.5])('rejects %s as a work priority', (value) => {
    const simulation = new Simulation(options);
    expect(() => simulation.enqueue({ type: 'setWorkPriority', value })).toThrow(RangeError);
    expect(simulation.pendingCommandCount).toBe(0);
  });

  it('copies a command, so changing it after queueing has no effect', () => {
    const simulation = new Simulation(options);
    const command = { type: 'setWorkPriority' as const, value: 30 };
    simulation.enqueue(command);
    command.value = 99;
    simulation.advance(100);
    expect(simulation.world.workPriority).toBe(30);
  });

  it('refuses a replay that is too short to use the whole log', () => {
    const log = [{ tick: 5, command: { type: 'setWorkPriority' as const, value: 1 } }];
    expect(() => replay(options, log, 5)).toThrow('0 of 1');
  });
});

describe('starting money and stock', () => {
  it('records the starting treasury as issued money', () => {
    const { world } = new Simulation({ ...options, treasury: 120, stock: { 'item.turnip': 7 } });
    expect(world).toMatchObject({ treasury: 120, moneyIssued: 120, stock: { 'item.turnip': 7 } });
  });

  it.each([
    ['a negative treasury', { treasury: -1 }],
    ['fractional money', { treasury: 1.5 }],
    ['negative stock', { stock: { 'item.turnip': -1 } }],
    ['an item missing from content', { stock: { 'item.unknown': 1 } }],
  ])('rejects %s', (_, holdings) => {
    expect(() => new Simulation({ ...options, ...holdings })).toThrow(RangeError);
  });
});

describe('activities', () => {
  it('gives everyone an activity and changes it over time', () => {
    const simulation = new Simulation(options);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      simulation.advance(100);
      for (const person of simulation.world.people) {
        expect(person.ticksRemaining).toBeGreaterThan(0);
        seen.add(String(person.activityId));
      }
    }
    expect([...seen].sort()).toEqual([
      'activity.gossip',
      'activity.rest',
      'activity.toil',
      'activity.wander',
    ]);
  });

  it('leads to more work at a high work priority than at a low one', () => {
    const workingTicks = (value: number): number => {
      const simulation = new Simulation(options);
      simulation.enqueue({ type: 'setWorkPriority', value });
      let count = 0;
      for (let i = 0; i < 2000; i++) {
        simulation.advance(100);
        count += simulation.world.people.filter((p) => p.activityId === 'activity.toil').length;
      }
      return count;
    };
    expect(workingTicks(100)).toBeGreaterThan(workingTicks(0));
  });
});
