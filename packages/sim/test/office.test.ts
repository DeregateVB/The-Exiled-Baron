import type { ContentPack } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import {
  type Appointment,
  appointmentOf,
  type Command,
  CommandError,
  findLineageProblems,
  MAX_APPOINTMENT_DEPTH,
  type Person,
  replay,
  Simulation,
  type WorldState,
} from '../src/index.ts';
import { changeFeeling } from '../src/minds.ts';
import { createRngStream, nextInt } from '../src/rng.ts';
import { officeContent, options, runTicks } from './fixture.ts';

const DAY = officeContent.ticksPerDay;
const officeOptions = { ...options, content: officeContent, treasury: 1000 };
const mandate = { mandateScope: 'crew', budgetCap: 7, riskTolerance: 1 } as const;
const appointDan = { type: 'appoint', personId: 4, jobId: 'job.helper', ...mandate } as const;

interface Village {
  readonly simulation: Simulation;
  readonly world: WorldState;
  person(id: number): Person;
  role(id: number): Appointment;
}

/** Ann (1) appointed Ben (2), who appointed Cat (3). Dan (4) and the strangers (5 to 8) hold no job. */
function village(overrides: Partial<typeof officeOptions> = {}): Village {
  const simulation = new Simulation({ ...officeOptions, ...overrides });
  const world = simulation.world as WorldState;
  return {
    simulation,
    world,
    person(id) {
      const person = world.people[id - 1];
      if (!person) {
        throw new Error(`No person ${id}`);
      }
      return person;
    },
    role(id) {
      const role = appointmentOf(world.appointments, id);
      if (!role) {
        throw new Error(`Person ${id} holds no job`);
      }
      return role;
    },
  };
}

/** Keeps everyone busy, so that a tick changes only what the test is about. */
function keepBusy({ people }: WorldState): void {
  for (const person of people) {
    Object.assign(person, { activityId: 'activity.rest', ticksRemaining: 10_000, companionId: null });
  }
}

/** Lets one person finish an activity on the next tick. */
function finishing(person: Person, activityId: Person['activityId'], companionId: number | null = null): void {
  Object.assign(person, { activityId, companionId, ticksRemaining: 1 });
}

const coinsHeld = ({ treasury, people }: WorldState): number =>
  people.reduce((sum, { purse }) => sum + purse, treasury);

function order(simulation: Simulation, ...commands: Command[]): (string | undefined)[] {
  const before = simulation.commandLog.length;
  commands.forEach((command) => {
    simulation.enqueue(command);
  });
  runTicks(simulation, 1);
  return simulation.commandLog.slice(before).map(({ rejected }) => rejected);
}

describe('appointing by order', () => {
  it('puts someone directly under the player, in ID order, and they remember it', () => {
    const { simulation, world, person, role } = village();
    keepBusy(world);
    runTicks(simulation, 5);
    expect(order(simulation, appointDan)).toEqual([undefined]);
    expect(world.appointments.map(({ personId }) => personId)).toEqual([1, 2, 3, 4]);
    expect(role(4)).toEqual({
      personId: 4,
      jobId: 'job.helper',
      appointedById: null,
      appointmentDepth: 0,
      ...mandate,
      budgetSpent: 0,
      loyalty: 50,
      appointedAtTick: 5,
    });
    expect(person(4).memories).toEqual([{ tick: 5, code: 'appointed', personId: null }]);
  });

  it('updates a mandate and leaves tenure, loyalty and helpers alone', () => {
    const { simulation, world, role } = village();
    keepBusy(world);
    role(1).loyalty = 77;
    const before = { ...role(1) };
    const changed = { mandateScope: 'self', budgetCap: 0, riskTolerance: 2 } as const;
    expect(order(simulation, { type: 'updateMandate', personId: 1, ...changed })).toEqual([undefined]);
    expect(role(1)).toEqual({ ...before, ...changed });
    expect(role(2).appointedById).toBe(1);
  });

  it.each<[string, unknown, string]>([
    ['an unknown person', { ...appointDan, personId: 99 }, 'unknown_person'],
    ['an unknown job', { ...appointDan, jobId: 'job.gone' }, 'unknown_job'],
    ['an unknown scope', { ...appointDan, mandateScope: 'world' }, 'invalid_command'],
    ['a negative budget', { ...appointDan, budgetCap: -1 }, 'invalid_command'],
    ['a fractional budget', { ...appointDan, budgetCap: 1.5 }, 'invalid_command'],
    ['an empty budget field', { ...appointDan, budgetCap: Number.NaN }, 'invalid_command'],
    ['an unknown risk', { type: 'updateMandate', personId: 1, ...mandate, riskTolerance: 3 }, 'invalid_command'],
    ['a dismissal of nobody', { type: 'dismiss', personId: 0 }, 'unknown_person'],
    ['an unknown order', { type: 'smite', personId: 1 }, 'invalid_command'],
  ])('refuses %s at once, with a code', (_, command, code) => {
    const { simulation } = village();
    const before = simulation.hash();
    let error: unknown;
    try {
      simulation.enqueue(command as Command);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(CommandError);
    expect((error as CommandError).code).toBe(code);
    expect(simulation.pendingCommandCount).toBe(0);
    expect(simulation.hash()).toBe(before);
  });

  it('refuses on its tick what has become impossible, without changing anything', () => {
    const { simulation } = village();
    const undisturbed = village().simulation;
    const refused = order(
      simulation,
      { ...appointDan, personId: 2 },
      { type: 'dismiss', personId: 4 },
      { type: 'updateMandate', personId: 4, ...mandate },
    );
    expect(refused).toEqual(['already_in_office', 'no_office', 'no_office']);
    runTicks(undisturbed, 1);
    expect(simulation.hash()).toBe(undisturbed.hash());
  });

  it('judges each waiting order by what the ones before it did', () => {
    const { simulation, role } = village();
    const swap: Command[] = [
      { type: 'dismiss', personId: 2 },
      { ...appointDan, personId: 2, jobId: 'job.chief' },
      { ...appointDan, personId: 2 },
    ];
    expect(order(simulation, ...swap)).toEqual([undefined, undefined, 'already_in_office']);
    expect(role(2)).toMatchObject({ jobId: 'job.chief', appointedById: null });
  });

  it('drops unknown fields, so that the game can still be saved', () => {
    const { simulation } = village();
    simulation.pause();
    simulation.enqueue({ type: 'dismiss', personId: 2, note: 'x' } as Command);
    expect(() => simulation.exportSave()).not.toThrow();
  });
});

describe('dismissal', () => {
  it('moves the whole branch up, and everyone concerned remembers it', () => {
    const { simulation, world, person, role } = village();
    keepBusy(world);
    changeFeeling(person(2), 1, 40);
    order(simulation, { type: 'dismiss', personId: 1 });
    expect(world.appointments.map((a) => [a.personId, a.appointedById, a.appointmentDepth])).toEqual([
      [2, null, 0],
      [3, 2, 1],
    ]);
    expect(person(1).memories.at(-1)).toEqual({ tick: 0, code: 'dismissed', personId: null });
    expect(person(2).memories.at(-1)).toEqual({ tick: 0, code: 'patron_lost', personId: 1 });
    // Cat still answers to Ben.
    expect(person(3).memories.map(({ code }) => code)).toEqual(['appointed']);
    expect(role(2).loyalty).toBe(35);
  });

  it('costs no loyalty among helpers who did not like their patron', () => {
    const { simulation, world, role } = village();
    keepBusy(world);
    order(simulation, { type: 'dismiss', personId: 1 });
    expect(role(2).loyalty).toBe(50);
  });

  it('turns the dismissed against the patron who did not protect them, and leaves them their purse', () => {
    const { simulation, world, person, role } = village();
    keepBusy(world);
    person(2).purse = 9;
    world.moneyIssued += 9;
    order(simulation, { type: 'dismiss', personId: 2 });
    expect(person(2).relationships).toEqual([{ personId: 1, feeling: -10 }]);
    expect(person(2).purse).toBe(9);
    expect(role(3)).toMatchObject({ appointedById: 1, appointmentDepth: 1 });
  });
});

describe('hiring', () => {
  const hire = (arrange: (v: Village) => void = () => undefined): Village => {
    const v = village();
    keepBusy(v.world);
    finishing(v.person(2), 'activity.hire', 4);
    // Ben is one step down already, so Dan would be the second.
    arrange(v);
    runTicks(v.simulation, 1);
    return v;
  };
  const wasHired = ({ world }: Village): boolean => appointmentOf(world.appointments, 4) !== null;

  it('gives a helper the job, a narrower mandate and a memory of their patron', () => {
    const v = hire();
    expect(v.role(4)).toMatchObject({
      jobId: 'job.helper',
      appointedById: 2,
      appointmentDepth: 2,
      mandateScope: 'self',
      budgetCap: 0,
      riskTolerance: 2,
    });
    expect(v.person(4).memories.at(-1)).toEqual({ tick: 0, code: 'appointed', personId: 2 });
    expect(v.person(4).relationships).toEqual([{ personId: 2, feeling: 10 }]);
  });

  it('halves the budget from a village to a crew', () => {
    const v = village();
    keepBusy(v.world);
    finishing(v.person(1), 'activity.hire', 4);
    runTicks(v.simulation, 1);
    expect(v.role(4)).toMatchObject({ mandateScope: 'crew', budgetCap: 4, appointmentDepth: 1 });
  });

  it.each<[string, (v: Village) => void]>([
    ['the budget does not cover another wage', ({ role }) => (role(2).budgetCap = 5)],
    ['the mandate covers only their own work', ({ role }) => (role(2).mandateScope = 'self')],
    ['the chain would get too deep', ({ role }) => (role(2).appointmentDepth = MAX_APPOINTMENT_DEPTH)],
    ['they were dismissed in the meantime', ({ simulation }) => {
      simulation.enqueue({ type: 'dismiss', personId: 2 });
    }],
  ])('comes to nothing if %s', (_, arrange) => {
    expect(wasHired(hire(arrange))).toBe(false);
  });

  it('leaves a candidate who found a job in the meantime where they are', () => {
    const v = hire(({ simulation }) => {
      simulation.enqueue(appointDan);
    });
    expect(v.role(4).appointedById).toBeNull();
  });

  it('happens by itself, with the friend they like best', () => {
    const v = village({ population: 6 });
    keepBusy(v.world);
    for (const id of [4, 5]) {
      v.person(id).activityId = 'activity.wander';
    }
    changeFeeling(v.person(2), 5, 60);
    Object.assign(v.person(2), { activityId: null, ticksRemaining: 0, needs: {} });
    runTicks(v.simulation, 1);
    expect(v.person(2)).toMatchObject({ activityId: 'activity.hire', companionId: 5 });
    expect(v.person(2).reasons).toContainEqual({ code: 'company', contentId: null, personId: 5, points: 120 });
    expect(v.person(2).reasons).toContainEqual({ code: 'mandate', contentId: null, personId: null, points: 100 });
  });
});

describe('work', () => {
  it('mints its coins when it is finished', () => {
    const { simulation, world, person } = village();
    keepBusy(world);
    finishing(person(5), 'activity.toil');
    runTicks(simulation, 1);
    expect(world).toMatchObject({ treasury: 1001, moneyIssued: 1001 });
  });
});

describe('skimming', () => {
  /** Ben skims on the first tick of a world whose audit stream starts with this kind of draw. */
  const skim = (caught: boolean, arrange: (v: Village) => void = () => undefined): Village => {
    const seed = Array.from({ length: 200 }, (_, i) => i).find((candidate) => {
      const draw = nextInt(createRngStream(candidate, 'audit'), 1, 100);
      return caught ? draw <= 15 : draw > 45;
    });
    const v = village({ seed: seed ?? 0 });
    keepBusy(v.world);
    finishing(v.person(2), 'activity.pilfer');
    arrange(v);
    runTicks(v.simulation, 1);
    return v;
  };

  it('moves coins from the treasury to their purse, within the budget', () => {
    const v = skim(false);
    expect(v.person(2).purse).toBe(2);
    expect(v.role(2).budgetSpent).toBe(2);
    expect(v.world).toMatchObject({ treasury: 998, moneyIssued: 1000 });
    expect(v.person(2).memories.at(-1)).toEqual({ tick: 0, code: 'skimmed', personId: 1 });
  });

  it.each<[string, (v: Village) => void, number]>([
    ['the rest of the budget', ({ role }) => (role(2).budgetSpent = 6), 1],
    ['nothing from a spent budget', ({ role }) => (role(2).budgetSpent = 9), 0],
    ['the last coin of the treasury', ({ world }) => (world.treasury = world.moneyIssued = 1), 1],
    ['nothing from an empty treasury', ({ world }) => (world.treasury = world.moneyIssued = 0), 0],
  ])('takes no more than %s', (_, arrange, taken) => {
    const v = skim(false, arrange);
    expect(v.person(2).purse).toBe(taken);
    expect(v.world.treasury).toBeGreaterThanOrEqual(0);
    expect(coinsHeld(v.world)).toBe(v.world.moneyIssued);
  });

  it('that is noticed leaves the coins, and turns the two against each other', () => {
    const v = skim(true);
    expect(v.person(2).purse).toBe(0);
    expect(v.world.treasury).toBe(1000);
    expect(v.role(2).loyalty).toBe(40);
    expect(v.person(2).memories.at(-1)).toEqual({ tick: 0, code: 'caught_skimming', personId: 1 });
    expect(v.person(1).memories.at(-1)).toEqual({ tick: 0, code: 'quarrel', personId: 2 });
    expect(v.person(1).relationships).toEqual([{ personId: 2, feeling: -20 }]);
    expect(v.person(2).relationships).toEqual([{ personId: 1, feeling: -5 }]);
  });

  /** What Ben decides to do next, with a cautious mandate and nothing else on his mind. */
  const decide = (arrange: (v: Village) => void): Person => {
    const v = village();
    keepBusy(v.world);
    v.world.workPriority = 0;
    Object.assign(v.person(2), { activityId: null, ticksRemaining: 0, needs: {}, routineId: null });
    v.role(2).riskTolerance = 0;
    arrange(v);
    runTicks(v.simulation, 1);
    return v.person(2);
  };

  it('tempts the greedy and the disloyal, but not someone loyal', () => {
    const loyal = decide(({ role }) => (role(2).loyalty = 80));
    expect(loyal.activityId).not.toBe('activity.pilfer');
    const disloyal = decide(({ role }) => (role(2).loyalty = 10));
    expect(disloyal.activityId).toBe('activity.pilfer');
    expect(disloyal.reasons).toContainEqual({ code: 'loyalty', contentId: null, personId: 1, points: 240 });
    const greedy = decide(({ role, person }) => {
      role(2).loyalty = 80;
      person(2).traits = ['trait.grabby'];
    });
    expect(greedy.activityId).toBe('activity.pilfer');
  });

  it('tempts less within a day of being caught', () => {
    const wary = decide(({ role, person, world }) => {
      world.tick = 150;
      role(2).loyalty = 10;
      person(2).memories.push({ tick: 100, code: 'caught_skimming', personId: 1 });
    });
    expect(wary.activityId).not.toBe('activity.pilfer');
  });

  it('is not an option for people without a job', () => {
    const { simulation, world, person } = village();
    keepBusy(world);
    Object.assign(person(4), { ticksRemaining: 0, activityId: null, traits: ['trait.grabby'] });
    runTicks(simulation, 1);
    expect(person(4).activityId).not.toBe('activity.pilfer');
  });
});

describe('payday', () => {
  /** Runs the first tick of day 1, in which budgets reset, wages are paid and loyalty moves. */
  const payday = (arrange: (v: Village) => void = () => undefined): Village => {
    const v = village();
    keepBusy(v.world);
    v.world.tick = DAY;
    arrange(v);
    runTicks(v.simulation, 1);
    return v;
  };

  it('pays helpers out of their patron\u2019s budget, and the player\u2019s own appointees nothing', () => {
    const v = payday(({ role }) => (role(1).budgetSpent = 9));
    expect(v.world.people.map(({ purse }) => purse)).toEqual([0, 3, 3, 0, 0, 0, 0, 0]);
    expect(v.world.appointments.map(({ budgetSpent }) => budgetSpent)).toEqual([3, 3, 0]);
    expect(v.world).toMatchObject({ treasury: 994, moneyIssued: 1000 });
  });

  it.each<[string, (v: Village) => void]>([
    ['the patron\u2019s budget is too small', ({ role }) => (role(1).budgetCap = 2)],
    ['the treasury is too empty', ({ world }) => (world.treasury = world.moneyIssued = 2)],
  ])('leaves a helper unpaid if %s, which they resent', (_, arrange) => {
    const v = payday(arrange);
    expect(v.person(2).purse).toBe(0);
    expect(v.person(2).memories.at(-1)).toEqual({ tick: DAY, code: 'unpaid', personId: 1 });
    expect(v.person(2).relationships).toContainEqual({ personId: 1, feeling: -4 });
    expect(v.role(2).loyalty).toBe(45);
    expect(coinsHeld(v.world)).toBe(v.world.moneyIssued);
  });

  it('happens once a day, and not when the world starts', () => {
    const { simulation, world } = village();
    keepBusy(world);
    const pursesAfter = (ticks: number): number => {
      runTicks(simulation, ticks);
      return world.people.reduce((sum, { purse }) => sum + purse, 0);
    };
    expect(pursesAfter(DAY)).toBe(0);
    expect(pursesAfter(1)).toBe(6);
    expect(pursesAfter(DAY - 1)).toBe(6);
    expect(pursesAfter(1)).toBe(12);
  });

  it('moves loyalty by at most 5 a day towards what pay, feelings and mandate make of it', () => {
    expect(payday().role(2).loyalty).toBe(55);
    expect(payday(({ person }) => {
      changeFeeling(person(2), 1, -100);
    }).role(2).loyalty).toBe(45);
    // 50 base + 1 day in office, and 20 less for a crew without a budget.
    expect(payday(({ role }) => Object.assign(role(1), { budgetCap: 0, loyalty: 32 })).role(1).loyalty).toBe(31);
  });

  it('brings colleagues closer, and friends among them make for loyalty', () => {
    const withColleague = (feeling: number): Village =>
      payday(({ world, role, person }) => {
        // Cat now serves under Ann too, next to Ben.
        Object.assign(role(3), { appointedById: 1, appointmentDepth: 1, loyalty: 64 });
        changeFeeling(person(3), 2, feeling);
        world.treasury = world.moneyIssued;
      });
    const friends = withColleague(40);
    expect(friends.person(3).relationships).toContainEqual({ personId: 2, feeling: 41 });
    expect(friends.person(2).relationships).toContainEqual({ personId: 3, feeling: 1 });
    expect(friends.role(3).loyalty).toBeGreaterThan(withColleague(-40).role(3).loyalty);
  });
});

describe('a village that runs itself', () => {
  const script = (simulation: Simulation): void => {
    runTicks(simulation, 450);
    simulation.enqueue({ type: 'dismiss', personId: 1 });
    runTicks(simulation, 300);
    simulation.enqueue({ type: 'appoint', personId: 1, jobId: 'job.chief', mandateScope: 'village', budgetCap: 12, riskTolerance: 2 });
    simulation.enqueue({ type: 'dismiss', personId: 1 });
    simulation.enqueue({ type: 'dismiss', personId: 1 });
    runTicks(simulation, 1250);
  };

  const grabby: ContentPack = {
    ...officeContent,
    cast: officeContent.cast.map((member) => ({ ...member, traits: [...member.traits, 'trait.grabby'] })),
  };
  const source = { ...officeOptions, treasury: 0, content: grabby };
  /** As in determinism.test.ts: changes only together with behaviour or the state shape, on purpose. */
  const REFERENCE_HASH = 'f802b9aa1c60745b';

  it('matches the stored reference hash, whatever the order of entries in content', () => {
    const shuffled: ContentPack = {
      ...grabby,
      activities: [...grabby.activities].reverse(),
      traits: [...grabby.traits].reverse(),
      jobs: [...grabby.jobs].reverse(),
    };
    for (const content of [grabby, shuffled]) {
      const simulation = new Simulation({ ...source, content });
      script(simulation);
      expect(simulation.hash()).toBe(REFERENCE_HASH);
    }
  });

  it('hires, skims and pays within every rule, and replays to the same hash', () => {
    const simulation = new Simulation(source);
    const { world } = simulation;
    const personIds = new Set(world.people.map(({ id }) => id));
    const codes = new Set<string>();
    let most = 0;
    const inner = simulation.advance.bind(simulation);
    simulation.advance = (elapsedMs) => {
      const ticks = inner(elapsedMs);
      expect(findLineageProblems(world.appointments, personIds)).toEqual([]);
      expect(Math.max(...world.appointments.map((a) => a.appointmentDepth))).toBeLessThanOrEqual(2);
      expect(coinsHeld(world as WorldState)).toBe(world.moneyIssued);
      world.people.forEach(({ memories }) => memories.forEach(({ code }) => codes.add(code)));
      most = Math.max(most, world.appointments.length);
      return ticks;
    };
    script(simulation);
    expect(most).toBeGreaterThan(3);
    expect(codes).toEqual(
      new Set(['appointed', 'caught_skimming', 'dismissed', 'good_talk', 'patron_lost', 'quarrel', 'skimmed']),
    );
    expect(simulation.commandLog.map(({ rejected }) => rejected)).toEqual([
      undefined,
      undefined,
      undefined,
      'no_office',
    ]);
    const replayed = replay(source, simulation.commandLog, world.tick);
    expect(replayed.hash()).toBe(simulation.hash());
    expect(replayed.commandLog).toEqual(simulation.commandLog);
  });
});
