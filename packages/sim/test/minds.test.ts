import type { ContentPack } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import {
  FEELING_MAX,
  MEMORIES_KEPT,
  NEED_MAX,
  type Person,
  REASONS_KEPT,
  Simulation,
  type WorldState,
} from '../src/index.ts';
import { changeFeeling, strongestReasons } from '../src/minds.ts';
import { fixtureContent, options, runTicks } from './fixture.ts';

/** Ready to decide on the next tick, with nothing on their mind. */
const quiet = { activityId: null, ticksRemaining: 0, traits: [], routineId: null };

/** Starts a world, arranges it, and lets everyone who is free decide once. */
function decide(
  arrange: (people: Person[], world: WorldState) => void,
  overrides: Partial<typeof options> = {},
): Person[] {
  const simulation = new Simulation({ ...options, ...overrides });
  const world = simulation.world as WorldState;
  world.appointments.length = 0;
  world.workPriority = 0;
  for (const person of world.people) {
    Object.assign(person, quiet, { needs: { 'need.sleep': 0, 'need.talk': 0 } });
  }
  arrange(world.people, world);
  runTicks(simulation, 1);
  return world.people;
}

/** Keeps someone busy with an activity for a while. */
const doing = (person: Person | undefined, activityId: Person['activityId']): void => {
  Object.assign(person ?? {}, { activityId, ticksRemaining: 50 });
};

describe('decisions', () => {
  it('pick the highest score and say what it is made of', () => {
    const [ann] = decide(
      ([person], world) => {
        world.workPriority = 50;
        Object.assign(person ?? {}, { traits: ['trait.busy'], routineId: 'routine.plain' });
      },
      { population: 1 },
    );
    // 20 base + 100 priority + 90 trait + 150 routine, against 130 for wandering.
    expect(ann?.activityId).toBe('activity.toil');
    expect(ann?.reasons).toEqual([
      { code: 'routine', contentId: 'routine.plain', personId: null, points: 150 },
      { code: 'work_priority', contentId: null, personId: null, points: 100 },
      { code: 'trait', contentId: 'trait.busy', personId: null, points: 90 },
    ]);
  });

  it('weigh a pressing need far more than a mild one', () => {
    const activityAt = (level: number): unknown =>
      decide(([person]) => Object.assign(person?.needs ?? {}, { 'need.sleep': level }), {
        population: 1,
      })[0]?.activityId;
    expect(activityAt(2500)).toBe('activity.wander');
    expect(activityAt(5000)).toBe('activity.rest');
  });

  it('follow the time of day', () => {
    const at = (tick: number): unknown =>
      decide(
        ([person], world) => {
          world.tick = tick;
          Object.assign(person ?? {}, { routineId: 'routine.plain' });
        },
        { population: 1 },
      )[0]?.activityId;
    expect(at(0)).toBe('activity.toil');
    expect(at(60)).toBe('activity.rest');
    expect(at(100)).toBe('activity.toil');
  });

  it('count the duty of a role', () => {
    const [ann] = decide(
      (_, world) => {
        world.workPriority = 40;
        world.appointments.push({
          personId: 1,
          jobId: 'job.chief',
          appointedById: null,
          appointmentDepth: 0,
          mandateScope: 'village',
          budgetCap: 0,
          budgetSpent: 0,
          riskTolerance: 1,
          loyalty: 50,
          appointedAtTick: 0,
        });
      },
      { population: 1 },
    );
    expect(ann?.activityId).toBe('activity.toil');
    expect(ann?.reasons).toContainEqual({
      code: 'duty',
      contentId: 'job.chief',
      personId: null,
      points: 40,
    });
  });

  it('break exact ties with the seed, not with the order of content', () => {
    const [toil] = fixtureContent.activities.filter(({ id }) => id === 'activity.toil');
    const twins = (order: 1 | -1): ContentPack => ({
      ...fixtureContent,
      activities: (['activity.left', 'activity.right'] as const)
        .map((id) => ({ ...(toil as NonNullable<typeof toil>), id }))
        .sort((a, b) => (a.id < b.id ? -order : order)),
    });
    const choices = Array.from({ length: 40 }, (_, seed) =>
      ([1, -1] as const).map(
        (order) => decide(() => undefined, { seed, population: 1, content: twins(order) })[0]?.activityId,
      ),
    );
    expect(new Set(choices.flat())).toEqual(new Set(['activity.left', 'activity.right']));
    expect(choices.every(([a, b]) => a === b)).toBe(true);
  });

  it('draw no random number when nothing is tied', () => {
    const simulation = new Simulation({ ...options, population: 1 });
    const before = [...simulation.world.rng.mind];
    (simulation.world as WorldState).workPriority = 100;
    runTicks(simulation, 1);
    expect(simulation.world.rng.mind).toEqual(before);
  });
});

describe('company', () => {
  const lonely = (person: Person | undefined): void => {
    Object.assign(person?.needs ?? {}, { 'need.talk': 9000 });
  };

  it('needs someone whose activity allows it', () => {
    const talkTo = (activityId: Person['activityId']): Person | undefined =>
      decide(
        ([first, second]) => {
          lonely(first);
          doing(second, activityId);
        },
        { population: 2 },
      )[0];
    expect(talkTo('activity.toil')).toMatchObject({ activityId: 'activity.wander', companionId: null });
    expect(talkTo('activity.wander')).toMatchObject({ activityId: 'activity.gossip', companionId: 2 });
  });

  it('goes to the person they like best', () => {
    const [first] = decide(
      ([person, ...others]) => {
        lonely(person);
        others.forEach((other) => {
          doing(other, 'activity.wander');
        });
        person?.relationships.push({ personId: 2, feeling: -20 }, { personId: 3, feeling: 30 });
      },
      { population: 4 },
    );
    expect(first?.companionId).toBe(3);
    expect(first?.reasons).toContainEqual({
      code: 'company',
      contentId: null,
      personId: 3,
      points: 60,
    });
  });

  it.each([
    ['good_talk', 'recent_talk', -150],
    ['quarrel', 'recent_quarrel', -300],
  ] as const)('is put off by a %s within the last day, and not after that', (code, reason, points) => {
    const after = (ticks: number): Person | undefined =>
      decide(
        ([first, second], world) => {
          world.tick = 1000;
          lonely(first);
          doing(second, 'activity.wander');
          first?.memories.push({ tick: 1000 - ticks, code, personId: 2 });
        },
        { population: 2 },
      )[0];
    const spoken = { code: reason, contentId: null, personId: 2, points };
    expect(after(99)?.reasons).toContainEqual(spoken);
    expect(after(100)?.companionId).toBe(2);
    expect(after(100)?.reasons).not.toContainEqual(spoken);
  });

  it('leaves both with a memory and a feeling, each in their own way', () => {
    const simulation = new Simulation({ ...options, population: 2 });
    const world = simulation.world as WorldState;
    const [ann, ben] = world.people;
    Object.assign(ann ?? {}, { activityId: 'activity.gossip', ticksRemaining: 1, companionId: 2 });
    doing(ben, 'activity.wander');
    runTicks(simulation, 1);
    // The seed makes this one a good talk. Ben is warm, which adds 3.
    expect(ann?.memories.at(-1)).toEqual({ tick: 0, code: 'good_talk', personId: 2 });
    expect(ben?.memories.at(-1)).toEqual({ tick: 0, code: 'good_talk', personId: 1 });
    expect(ann?.relationships).toEqual([{ personId: 2, feeling: 5 }]);
    expect(ben?.relationships).toEqual([{ personId: 1, feeling: 8 }]);
  });
});

describe('minds over time', () => {
  it('stay within their limits, and both kinds of talk happen', () => {
    const simulation = new Simulation(options);
    const codes = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      runTicks(simulation, 1);
      for (const person of simulation.world.people) {
        for (const level of Object.values(person.needs)) {
          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(NEED_MAX);
        }
        expect(person.memories.length).toBeLessThanOrEqual(MEMORIES_KEPT);
        expect(person.reasons.length).toBeLessThanOrEqual(REASONS_KEPT);
        expect(person.reasons.length).toBeGreaterThan(0);
        person.memories.forEach(({ code }) => codes.add(code));
      }
    }
    expect([...codes].sort()).toEqual(['appointed', 'good_talk', 'quarrel']);
  });
});

describe('reasons', () => {
  it('are canonical: the same parts in any order give the same list', () => {
    const parts = [
      { code: 'need', contentId: 'need.b', personId: null, points: 10 },
      { code: 'base', contentId: null, personId: null, points: 0 },
      { code: 'need', contentId: 'need.a', personId: null, points: -10 },
      { code: 'company', contentId: null, personId: 2, points: 10 },
      { code: 'trait', contentId: 'trait.a', personId: null, points: 5 },
    ] as const;
    const expected = [parts[3], parts[2], parts[0]];
    expect(strongestReasons(parts)).toEqual(expected);
    expect(strongestReasons([...parts].reverse())).toEqual(expected);
  });
});

describe('feelings', () => {
  it('stay in ID order and within their limits', () => {
    const person = { relationships: [] } as unknown as Person;
    for (const id of [5, 2, 9, 2]) {
      changeFeeling(person, id, id === 9 ? -500 : 60);
    }
    expect(person.relationships).toEqual([
      { personId: 2, feeling: FEELING_MAX },
      { personId: 5, feeling: 60 },
      { personId: 9, feeling: -FEELING_MAX },
    ]);
  });
});
