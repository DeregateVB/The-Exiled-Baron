import type { ContentPack } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { canonicalize, hashState } from '../src/hash.ts';
import {
  appointmentOf,
  type Command,
  CommandError,
  type ExpeditionOutcome,
  type ExpeditionReport,
  findGuildProblems,
  findLineageProblems,
  type Person,
  replay,
  SaveError,
  Simulation,
  type WorldState,
} from '../src/index.ts';
import { changeFeeling } from '../src/minds.ts';
import { createRngStream } from '../src/rng.ts';
import { guildContent, options, runTicks } from './fixture.ts';

const PIT = 'dungeon.pit';
const guildOptions = { ...options, content: guildContent, treasury: 100 };
const post = (reward: number, minPartySize = 1): Command => ({
  type: 'postBounty',
  dungeonId: PIT,
  reward,
  minPartySize,
});
const cancel = (bountyId: number): Command => ({ type: 'cancelBounty', bountyId });
/** Longer than any expedition or wait. */
const LONG = 40;

interface Village {
  readonly simulation: Simulation;
  readonly world: WorldState;
  person(id: number): Person;
}

/** Everyone is busy, so that only those a test frees decide anything. Ann (1) appointed Ben (2), who appointed Cat (3). */
function village(overrides: Partial<typeof guildOptions> = {}): Village {
  const simulation = new Simulation({ ...guildOptions, ...overrides });
  const world = simulation.world as WorldState;
  for (const person of world.people) {
    Object.assign(person, { activityId: 'activity.rest', ticksRemaining: 100_000 });
  }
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
  };
}

/** Lets people decide on the next tick. The bold always take a bounty if there is one. */
function free(people: readonly Person[], trait: 'trait.bold' | null = 'trait.bold'): void {
  for (const person of people) {
    Object.assign(person, { activityId: null, ticksRemaining: 0, traits: trait ? [trait] : [] });
  }
}

/** Gives orders, lets a tick take them, and returns why each was refused. */
function order(simulation: Simulation, ...commands: Command[]): (string | undefined)[] {
  const before = simulation.commandLog.length;
  commands.forEach((command) => {
    simulation.enqueue(command);
  });
  runTicks(simulation, 1);
  return simulation.commandLog.slice(before).map(({ rejected }) => rejected);
}

function expectSound(world: WorldState): void {
  const purses = world.people.reduce((sum, { purse }) => sum + purse, 0);
  const escrow = world.bounties.reduce((sum, { reward }) => sum + reward, 0);
  expect(world.treasury + purses + escrow).toBe(world.moneyIssued);
  expect(findGuildProblems(world, world.people, world.appointments)).toEqual([]);
  expect(findLineageProblems(world.appointments, new Set(world.people.map(({ id }) => id)))).toEqual([]);
}

type Returned = Extract<ExpeditionReport, { type: 'returned' }>;
const returns = ({ expeditionReports }: Simulation): Returned[] =>
  expeditionReports.flatMap((report) => (report.type === 'returned' ? [report] : []));

/**
 * Sends these people out for 7 coins and tries random streams until the expedition
 * ends this way. Everything before the return is the same for every stream.
 */
function expedition(
  outcome: ExpeditionOutcome,
  partyIds: readonly number[],
  prepare: (v: Village) => void = () => undefined,
  victimId?: number,
): Village & { readonly result: Returned } {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const v = village();
    prepare(v);
    Object.assign(v.world.rng, { expedition: createRngStream(attempt, 'test') });
    free(partyIds.map(v.person));
    order(v.simulation, post(7, partyIds.length));
    // Nobody leaves again right after the return.
    for (const person of v.world.people) {
      person.traits = [];
    }
    while (returns(v.simulation).length === 0) {
      runTicks(v.simulation, 1);
    }
    const [result] = returns(v.simulation);
    if (result?.outcome === outcome && (victimId === undefined || result.victimId === victimId)) {
      return { ...v, result };
    }
  }
  throw new Error(`No stream led to ${outcome}`);
}

describe('posting and cancelling bounties', () => {
  it('moves the reward into escrow, and back when it is cancelled', () => {
    const { simulation, world } = village();
    expect(order(simulation, post(30, 2))).toEqual([undefined]);
    expect(world.treasury).toBe(70);
    expect(world.bounties).toEqual([
      { id: 1, dungeonId: PIT, reward: 30, minPartySize: 2, postedAtTick: 0, volunteerIds: [] },
    ]);
    expectSound(world);
    expect(order(simulation, cancel(1))).toEqual([undefined]);
    expect(world).toMatchObject({ treasury: 100, bounties: [], nextBountyId: 2 });
    expectSound(world);
  });

  it('never uses a number twice', () => {
    const { simulation, world } = village();
    order(simulation, post(5), cancel(1), post(5));
    expect(world.bounties.map(({ id }) => id)).toEqual([2]);
    expect(order(simulation, cancel(1), cancel(99))).toEqual(['unknown_bounty', 'unknown_bounty']);
  });

  it('counts coins on the tick, after the orders before it', () => {
    const { simulation, world } = village();
    expect(order(simulation, post(60), post(60), cancel(1), post(100), post(1))).toEqual([
      undefined,
      'insufficient_treasury',
      undefined,
      undefined,
      'insufficient_treasury',
    ]);
    expect(world.treasury).toBe(0);
    expect(world.bounties).toMatchObject([{ id: 2, reward: 100 }]);
    expectSound(world);
  });

  it('changes nothing when an order is refused', () => {
    const { simulation } = village();
    const undisturbed = village().simulation;
    expect(order(simulation, post(101), cancel(1))).toEqual(['insufficient_treasury', 'unknown_bounty']);
    runTicks(undisturbed, 1);
    expect(simulation.hash()).toBe(undisturbed.hash());
  });

  it.each<[string, unknown, string]>([
    ['no reward', post(0), 'invalid_command'],
    ['a negative reward', post(-5), 'invalid_command'],
    ['a fractional reward', post(1.5), 'invalid_command'],
    ['an empty reward field', post(Number.NaN), 'invalid_command'],
    ['a party of nobody', post(5, 0), 'invalid_command'],
    ['a party of five', post(5, 5), 'invalid_command'],
    ['an unknown dungeon', { ...post(5), dungeonId: 'dungeon.gone' }, 'unknown_dungeon'],
    ['cancelling nothing', cancel(0), 'invalid_command'],
  ])('refuses %s at once, with a code', (_, command, code) => {
    const { simulation } = village();
    let error: unknown;
    try {
      simulation.enqueue(command as Command);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(CommandError);
    expect((error as CommandError).code).toBe(code);
    expect(simulation.pendingCommandCount).toBe(0);
  });

  it('does not cancel while the party is away', () => {
    const { simulation, world, person } = village();
    free([person(4)]);
    order(simulation, post(10));
    expect(order(simulation, cancel(1))).toEqual(['bounty_active']);
    expect(world.bounties).toHaveLength(1);
    expect(world.treasury).toBe(90);
  });

  it('frees volunteers who are still waiting', () => {
    const { simulation, world, person } = village();
    free([person(4)]);
    order(simulation, post(10, 2));
    expect(person(4).activityId).toBe('activity.wait');
    order(simulation, cancel(1));
    expect(person(4).activityId).not.toBe('activity.wait');
    expectSound(world);
  });
});

describe('parties', () => {
  it('leave as soon as enough people have volunteered', () => {
    const { simulation, world, person } = village();
    free([person(6)]);
    order(simulation, post(10, 2));
    expect(world.bounties[0]?.volunteerIds).toEqual([6]);
    expect(world.expeditions).toEqual([]);
    free([person(4)]);
    runTicks(simulation, 1);
    expect(world.bounties[0]?.volunteerIds).toEqual([]);
    expect(world.expeditions).toEqual([
      { bountyId: 1, dungeonId: PIT, partyIds: [4, 6], phase: 'travel', ticksRemaining: 5, omen: false },
    ]);
    expect([person(4), person(6)].map(({ activityId }) => activityId)).toEqual([
      'activity.away',
      'activity.away',
    ]);
    expect(simulation.expeditionReports).toEqual([
      { type: 'departed', tick: 1, bountyId: 1, dungeonId: PIT, partyIds: [4, 6] },
    ]);
    runTicks(simulation, 5);
    expect(world.expeditions[0]?.phase).toBe('delve');
    expectSound(world);
  });

  it('give up if too few volunteer, and hold off for a day', () => {
    const { simulation, world, person } = village();
    free([person(4)]);
    order(simulation, post(10, 2));
    person(4).traits = [];
    runTicks(simulation, LONG);
    expect(world.bounties[0]?.volunteerIds).toEqual([]);
    expect(person(4).memories.map(({ code }) => code)).toContain('party_not_formed');
    expect(person(4).lastRefusal?.reasons[0]).toMatchObject({ code: 'recent_no_party', points: -600 });
    expectSound(world);
  });

  it('cannot take more than one bounty per person, or one bounty twice', () => {
    const { simulation, world, person } = village();
    free([1, 4, 5, 6].map(person));
    order(simulation, post(10), post(10), post(10, 2));
    expect(world.expeditions).toHaveLength(3);
    expect(world.expeditions.flatMap(({ partyIds }) => partyIds).sort()).toEqual([1, 4, 5, 6]);
    expectSound(world);
  });
});

describe('outcomes', () => {
  it('a success pays the escrow in whole coins, brings loot and calms the dungeon', () => {
    const { world, person, result } = expedition('success', [1, 4, 5], ({ world: w }) => {
      w.dungeonPressure[PIT] = 6;
    });
    // 7 coins for 3 people: the coin left over goes to the first.
    expect([1, 4, 5].map((id) => person(id).purse)).toEqual([3, 2, 2]);
    expect(world).toMatchObject({ treasury: 93, bounties: [], expeditions: [] });
    expect(world.dungeonPressure[PIT]).toBe(2);
    expect(result.reward).toBe(7);
    expect(Object.values(result.loot).reduce((sum, quantity) => sum + quantity, 0)).toBeGreaterThan(2);
    expect(world.stock).toEqual(result.loot);
    for (const id of [1, 4, 5]) {
      expect(person(id).memories.at(-1)).toMatchObject({ code: 'expedition_won', personId: null });
    }
    expectSound(world);
  });

  it('a retreat brings everyone home with nothing, and the bounty is open again', () => {
    const { simulation, world, person, result } = expedition('retreat', [4, 5]);
    expect(result).toMatchObject({ reward: 0, loot: {}, victimId: null });
    expect(world.bounties).toMatchObject([{ id: 1, reward: 7, volunteerIds: [] }]);
    expect(world).toMatchObject({ treasury: 93, expeditions: [], stock: {} });
    expect(person(4).memories.at(-1)?.code).toBe('expedition_retreated');
    expect(order(simulation, cancel(1))).toEqual([undefined]);
    expect(world.treasury).toBe(100);
    expectSound(world);
  });

  it('an injury heals with time, and the others remember it', () => {
    const { simulation, world, person } = expedition('injury', [4, 5], undefined, 5);
    const { injuredTicks } = person(5);
    expect(injuredTicks).toBeGreaterThanOrEqual(1200);
    expect(person(5).memories.at(-1)?.code).toBe('injured');
    expect(person(4).memories.at(-1)).toMatchObject({ code: 'friend_injured', personId: 5 });
    expect(person(4).injuredTicks).toBe(0);
    expect(world.bounties).toHaveLength(1);
    expectSound(world);
    runTicks(simulation, injuredTicks - 1);
    expect(person(5).injuredTicks).toBe(1);
    runTicks(simulation, 5);
    expect(person(5).injuredTicks).toBe(0);
  });

  it('a death ends their job at once, and whoever they appointed moves up', () => {
    const { simulation, world, person } = expedition(
      'death',
      [2, 4, 5],
      ({ person: p }) => {
        changeFeeling(p(3), 2, 40);
        p(2).purse = 3;
        p(2).injuredTicks = 500;
      },
      2,
    );
    expect(person(2)).toMatchObject({
      alive: false,
      activityId: null,
      ticksRemaining: 0,
      injuredTicks: 0,
      purse: 3,
    });
    expect(person(2).memories.at(-1)?.code).toBe('died');
    expect(appointmentOf(world.appointments, 2)).toBeNull();
    expect(appointmentOf(world.appointments, 3)).toMatchObject({
      appointedById: 1,
      appointmentDepth: 1,
      loyalty: 35,
    });
    // Cat loses a patron and a friend, the party an ally.
    expect(person(3).memories.slice(-2).map(({ code }) => code)).toEqual(['patron_died', 'ally_died']);
    for (const [id, other] of [
      [4, 5],
      [5, 4],
    ] as const) {
      expect(person(id).memories.at(-1)).toMatchObject({ code: 'ally_died', personId: 2 });
      expect(person(id).relationships).toContainEqual({ personId: other, feeling: 10 });
    }
    expect(world.bounties).toHaveLength(1);

    const dead = structuredClone(person(2));
    const mandate = { mandateScope: 'self', budgetCap: 0, riskTolerance: 1 } as const;
    expect(
      order(
        simulation,
        { type: 'appoint', personId: 2, jobId: 'job.helper', ...mandate },
        { type: 'dismiss', personId: 2 },
        { type: 'updateMandate', personId: 2, ...mandate },
      ),
    ).toEqual(['person_dead', 'person_dead', 'person_dead']);
    free(world.people.filter(({ alive }) => alive), null);
    // A day after the death, Ben leaves the list for the archive.
    for (let i = 0; i < 90; i++) {
      runTicks(simulation, 1);
      expect(world.people.some(({ companionId }) => companionId === 2)).toBe(false);
    }
    expect(person(2)).toEqual(dead);
    runTicks(simulation, 20);
    expect(world.people.some(({ id }) => id === 2)).toBe(false);
    expect(world.archive).toMatchObject([{ id: 2, name: 'Ben', lastJobId: 'job.helper', estate: 3 }]);
  });

  it('with five people left, nobody dies any more', () => {
    const deaths = (population: number): number => {
      let count = 0;
      for (let attempt = 0; attempt < 400; attempt++) {
        const v = village({ population });
        Object.assign(v.world.rng, { expedition: createRngStream(attempt, 'test') });
        free([v.person(4)]);
        order(v.simulation, post(5));
        runTicks(v.simulation, 21);
        count += v.world.people.filter(({ alive }) => !alive).length;
      }
      return count;
    };
    expect(deaths(6)).toBeGreaterThan(0);
    expect(deaths(5)).toBe(0);
  });

  it('a stronger party wins more often, and pressure makes it harder', () => {
    const wins = (partyIds: readonly number[], pressure: number): number => {
      let count = 0;
      for (let attempt = 0; attempt < 200; attempt++) {
        const v = village();
        v.world.dungeonPressure[PIT] = pressure;
        Object.assign(v.world.rng, { expedition: createRngStream(attempt, 'test') });
        free(partyIds.map(v.person));
        order(v.simulation, post(8, partyIds.length));
        runTicks(v.simulation, 21);
        count += returns(v.simulation)[0]?.outcome === 'success' ? 1 : 0;
      }
      return count;
    };
    // Out of 200: 30%, 70% for the chief, 90% for four people, and 10% at full pressure.
    expect(wins([4], 0)).toBeGreaterThan(40);
    expect(wins([4], 0)).toBeLessThan(80);
    expect(wins([1], 0)).toBeGreaterThan(wins([4], 0) + 40);
    expect(wins([4, 5, 6, 7], 0)).toBeGreaterThan(wins([1], 0));
    expect(wins([4], 10)).toBeLessThan(wins([4], 0) - 15);
  });
});

describe('dungeon pressure', () => {
  it('rises slowly and stops at its limit', () => {
    const { simulation, world } = village();
    runTicks(simulation, 50);
    expect(world.dungeonPressure[PIT]).toBe(0);
    runTicks(simulation, 1);
    expect(world.dungeonPressure[PIT]).toBe(1);
    runTicks(simulation, 1000);
    expect(world.dungeonPressure[PIT]).toBe(10);
  });
});

describe('deciding about a bounty', () => {
  const refusal = (prepare: (v: Village) => void, reward = 30, partySize = 1) => {
    const v = village();
    prepare(v);
    free([v.person(4)], null);
    order(v.simulation, post(reward, partySize));
    return v.person(4).lastRefusal;
  };
  const alwaysWork = ({ world }: Village): void => {
    world.workPriority = 100;
  };

  it('keeps why someone refused, and what they preferred', () => {
    const refused = refusal(alwaysWork);
    expect(refused).toMatchObject({ tick: 0, bountyId: 1 });
    expect(refused?.chosenPoints).toBeGreaterThan(refused?.points ?? 0);
    // 30 coins for an empty purse, and 10 points of strength too few.
    expect(refused?.reasons).toEqual([
      { code: 'reward', contentId: null, personId: null, points: 375 },
      { code: 'danger', contentId: PIT, personId: null, points: -100 },
    ]);
  });

  it.each<[string, (v: Village) => void, number]>([
    ['a full purse', ({ person }) => (person(4).purse = 60), -188],
    ['a restless dungeon', ({ world }) => (world.dungeonPressure[PIT] = 10), -200],
    ['an injury', ({ person }) => (person(4).injuredTicks = 50), -450],
    ['a recent death', remembers('ally_died'), -400],
    ['a recent injury', remembers('injured'), -250],
    ['an injured friend', remembers('friend_injured'), -100],
    ['a recent retreat', remembers('expedition_retreated'), -150],
    ['a recent win', remembers('expedition_won'), 100],
  ])('weighs %s', (_, change, difference) => {
    const before = refusal(alwaysWork, 10)?.points ?? 0;
    const after = refusal((v) => {
      alwaysWork(v);
      change(v);
    }, 10)?.points;
    expect((after ?? 0) - before).toBe(difference);
  });

  it('weighs loyalty to the patron', () => {
    const { simulation, world, person } = village();
    world.workPriority = 100;
    Object.assign(appointmentOf(world.appointments, 3) ?? {}, { loyalty: 10 });
    free([person(3)], null);
    order(simulation, post(1));
    expect(person(3).lastRefusal?.reasons).toContainEqual({
      code: 'allegiance',
      contentId: null,
      personId: 2,
      points: -80,
    });
  });

  it('is easier in good company', () => {
    const { simulation, world, person } = village();
    world.workPriority = 100;
    free([person(1)]);
    order(simulation, post(2, 2));
    free([person(4)], null);
    runTicks(simulation, 1);
    // The chief (30) and Dan (10) against a danger of 20.
    expect(person(4).lastRefusal?.reasons).toContainEqual(
      expect.objectContaining({ code: 'danger', points: 200 }),
    );
  });

  it('forgets the refusal once the bounty is gone or taken', () => {
    const { simulation, world, person } = village();
    world.workPriority = 100;
    free([person(4), person(5)], null);
    order(simulation, post(1));
    expect(person(4).lastRefusal).not.toBeNull();
    free([person(5)]);
    runTicks(simulation, 1);
    expect(person(5)).toMatchObject({ activityId: 'activity.away', lastRefusal: null });
    const other = village();
    other.world.workPriority = 100;
    free([other.person(4)], null);
    order(other.simulation, post(1));
    order(other.simulation, cancel(1));
    expect(other.person(4).lastRefusal).toBeNull();
  });

  function remembers(code: Person['memories'][number]['code']): (v: Village) => void {
    return ({ person }) => person(4).memories.push({ tick: 0, code, personId: null });
  }
});

/** Bold and ordinary people, several bounties, orders while running. */
function busyRun(content: ContentPack = guildContent, ticks = 900): Simulation {
  const simulation = new Simulation({ ...guildOptions, content, treasury: 500 });
  for (let tick = 0; tick < ticks; tick++) {
    if (tick % 60 === 0) {
      simulation.enqueue(post(20 + (tick % 7), (tick / 60) % 4 || 1));
    }
    if (tick % 200 === 150) {
      simulation.enqueue(cancel(tick / 50));
    }
    runTicks(simulation, 1);
  }
  return simulation;
}

describe('determinism and saves', () => {
  it('matches the stored reference hash, whatever the order of entries in content', () => {
    const run = busyRun();
    expect(returns(run).length).toBeGreaterThan(5);
    expectSound(run.world as WorldState);
    expect(run.hash()).toBe('421715e878db029e');
    const shuffled = {
      ...guildContent,
      activities: [...guildContent.activities].reverse(),
      items: [...guildContent.items].reverse(),
    };
    expect(busyRun(shuffled).hash()).toBe(run.hash());
  });

  it('replays to the same hash, refused orders included', () => {
    const run = busyRun();
    const replayed = replay({ ...guildOptions, treasury: 500 }, run.commandLog, run.world.tick);
    expect(replayed.hash()).toBe(run.hash());
    expect(replayed.expeditionReports).toEqual(run.expeditionReports);
  });

  /** One party of two away, one volunteer waiting, one order to come. */
  function midway(): Village {
    const v = village();
    free([4, 5].map(v.person));
    order(v.simulation, post(9, 2));
    order(v.simulation, post(11, 2));
    free([v.person(6)]);
    runTicks(v.simulation, 1);
    v.simulation.pause();
    v.simulation.enqueue(post(3));
    v.simulation.enqueue(cancel(1));
    return v;
  }

  it('continues a save with a party away and a volunteer waiting', () => {
    const { simulation, world } = midway();
    expect(world.expeditions).toMatchObject([{ bountyId: 1, partyIds: [4, 5] }]);
    expect(world.bounties).toMatchObject([{ id: 1 }, { id: 2, volunteerIds: [6] }]);
    const save = simulation.exportSave();
    const loaded = new Simulation({ save, content: guildContent });
    expect(loaded.exportSave()).toBe(save);
    for (const run of [simulation, loaded]) {
      run.resume();
      runTicks(run, 400);
    }
    expect(loaded.hash()).toBe(simulation.hash());
    expect(loaded.commandLog.map(({ rejected }) => rejected)).toEqual([undefined, 'bounty_active']);
    expect(returns(loaded)).toEqual(returns(simulation));
  });

  it('refunds bounties and brings everyone home if content has lost the dungeon', () => {
    const { simulation } = midway();
    const loaded = new Simulation({
      save: simulation.exportSave(),
      content: { ...guildContent, dungeons: [] },
    });
    expect(loaded.repairs).toEqual([{ type: 'dungeonRemoved', dungeonId: PIT }]);
    expect(loaded.world).toMatchObject({ treasury: 100, bounties: [], expeditions: [], dungeonPressure: {} });
    loaded.resume();
    runTicks(loaded, 50);
    expect(loaded.commandLog.map(({ rejected }) => rejected)).toEqual(['unknown_dungeon', 'unknown_bounty']);
    expectSound(loaded.world as WorldState);
    expect(() => loaded.exportSave()).not.toThrow();
  });

  it('opens bounties again if content has lost what parties do', () => {
    const { simulation } = midway();
    const activities = guildContent.activities.filter(({ effect }) => effect?.id !== 'be_away' && effect?.id !== 'join_party');
    const loaded = new Simulation({ save: simulation.exportSave(), content: { ...guildContent, activities } });
    expect(loaded.world.expeditions).toEqual([]);
    expect(loaded.world.bounties).toMatchObject([
      { id: 1, reward: 9, volunteerIds: [] },
      { id: 2, reward: 11, volunteerIds: [] },
    ]);
    loaded.resume();
    runTicks(loaded, 50);
    expectSound(loaded.world as WorldState);
  });

  type Loose = Record<string, unknown>;
  interface LooseWorld extends Loose {
    people: Loose[];
    bounties: Loose[];
    expeditions: Loose[];
  }
  it.each<[string, (world: LooseWorld) => void]>([
    ['a missing life', ({ people }) => Reflect.deleteProperty(people[0] ?? {}, 'alive')],
    ['a doubtful life', ({ people }) => Object.assign(people[0] ?? {}, { alive: 1 })],
    ['a dead office holder', ({ people }) => Object.assign(people[0] ?? {}, { alive: false })],
    ['a dead volunteer', ({ people }) => Object.assign(people[5] ?? {}, { alive: false })],
    ['a negative injury', ({ people }) => Object.assign(people[0] ?? {}, { injuredTicks: -1 })],
    ['a bounty without a reward', ({ bounties }) => Object.assign(bounties[0] ?? {}, { reward: 0 })],
    ['a bounty for five', ({ bounties }) => Object.assign(bounties[1] ?? {}, { minPartySize: 5 })],
    ['a bounty numbered ahead', (world) => (world.nextBountyId = 2)],
    ['a volunteer who is away', ({ bounties }) => Object.assign(bounties[1] ?? {}, { volunteerIds: [4] })],
    ['an expedition without a bounty', ({ bounties }) => bounties.shift()],
    ['an unknown phase', ({ expeditions }) => Object.assign(expeditions[0] ?? {}, { phase: 'lost' })],
    ['a party that is too small', ({ expeditions }) => Object.assign(expeditions[0] ?? {}, { partyIds: [4] })],
    ['the same expedition twice', ({ expeditions }) => expeditions.push({ ...expeditions[0] })],
    ['negative pressure', (world) => (world.dungeonPressure = { [PIT]: -1 })],
    [
      'a refusal of nothing',
      ({ people }) =>
        Object.assign(people[0] ?? {}, {
          lastRefusal: { tick: 0, bountyId: 9, points: 1, chosenPoints: 2, reasons: [] },
        }),
    ],
  ])('refuses a save with %s', (_, damage) => {
    const envelope = JSON.parse(midway().simulation.exportSave());
    damage(envelope.data.world);
    const { version, data } = envelope;
    const save = canonicalize({ ...envelope, checksum: hashState({ version, data }) });
    expect(() => new Simulation({ save, content: guildContent })).toThrow(SaveError);
  });
});
