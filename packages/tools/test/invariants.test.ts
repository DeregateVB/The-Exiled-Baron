import { content } from '@exiled-baron/content';
import { Simulation, type WorldState } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import { checkRun, findViolations } from '../src/invariants.ts';

const options = {
  seed: 7,
  population: 3,
  content,
  treasury: 50,
  stock: { 'item.grain': 20 },
};

function worldAfterOneTick(): WorldState {
  const simulation = new Simulation(options);
  simulation.advance(100);
  return simulation.world;
}

describe('state rules', () => {
  it('accept a healthy world', () => {
    expect(findViolations(worldAfterOneTick(), content)).toEqual([]);
  });

  it.each<[string, (world: WorldState) => void, string]>([
    ['negative stock', (w) => (w.stock['item.grain'] = -1), 'stock of item.grain is -1'],
    ['fractional stock', (w) => (w.stock['item.grain'] = 0.5), 'stock of item.grain is 0.5'],
    ['stock of an unknown item', (w) => (w.stock['item.gone'] = 1), 'unknown item item.gone'],
    ['coins from nowhere', (w) => (w.treasury += 1), '51 coins are held but 50 were issued'],
    ['vanished coins', (w) => (w.treasury -= 1), '49 coins are held but 50 were issued'],
    ['a negative treasury', (w) => (w.treasury = w.moneyIssued = -5), 'treasury is -5'],
    [
      'an unknown activity',
      ({ people: [first] }) => first && (first.activityId = 'activity.gone'),
      'person 1 refers to unknown activity activity.gone',
    ],
    [
      'a duplicate person ID',
      ({ people }) => people[0] && people.push({ ...people[0] }),
      'person ID 1 is out of order or duplicated',
    ],
  ])('catch %s', (_, damage, message) => {
    const world = worldAfterOneTick();
    damage(world);
    expect(findViolations(world, content)).toEqual([expect.stringContaining(message)]);
  });
});

describe('a checked run', () => {
  it('passes for the real simulation and applies commands along the way', () => {
    const result = checkRun(options, 1000);
    expect(result.problems).toEqual([]);
    expect(result.ticks).toBe(1000);
    expect(result.commands).toBeGreaterThan(5);
  });

  it('stops at the first tick that breaks a state rule', () => {
    class Counterfeiter extends Simulation {
      override advance(elapsedMs: number): number {
        const ticks = super.advance(elapsedMs);
        if (this.world.tick === 40) {
          (this.world as WorldState).treasury += 1;
        }
        return ticks;
      }
    }
    const result = checkRun(options, 1000, (source) => new Counterfeiter(source));
    expect(result.ticks).toBe(40);
    expect(result.problems).toEqual(['tick 40: 51 coins are held but 50 were issued']);
  });

  it('reports a fraction, which cannot be hashed, instead of crashing', () => {
    class Shaver extends Simulation {
      override advance(elapsedMs: number): number {
        (this.world as WorldState).stock['item.grain'] = 19.5;
        return super.advance(elapsedMs);
      }
    }
    const result = checkRun(options, 1000, (source) => new Shaver(source));
    expect(result).toMatchObject({ problems: ['tick 1: stock of item.grain is 19.5'], hash: null });
  });

  it('notices a run that its seed and commands do not explain', () => {
    class HiddenInfluence extends Simulation {
      override advance(elapsedMs: number): number {
        if (this.world.tick === 10) {
          (this.world as WorldState).workPriority = 3;
        }
        return super.advance(elapsedMs);
      }
    }
    const { problems } = checkRun(options, 1000, (source) => new HiddenInfluence(source));
    expect(problems).toContainEqual(expect.stringMatching(/^replay from the start: /));
  });

  it('notices state that a save does not carry', () => {
    class Forgetful extends Simulation {
      #ticksSinceStart = 0;

      override advance(elapsedMs: number): number {
        this.#ticksSinceStart += 1;
        if (this.#ticksSinceStart === 700) {
          this.enqueue({ type: 'setWorkPriority', value: 1 });
        }
        return super.advance(elapsedMs);
      }
    }
    const { problems } = checkRun(options, 1000, (source) => new Forgetful(source));
    expect(problems).toEqual([expect.stringMatching(/^save and reload at tick 500: /)]);
  });

  it('refuses a run too short to save halfway', () => {
    expect(() => checkRun(options, 1)).toThrow(RangeError);
  });
});
