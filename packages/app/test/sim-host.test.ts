import { content } from '@exiled-baron/content';
import { replay, Simulation, type WorldState } from '@exiled-baron/sim';
import { beforeEach, describe, expect, it } from 'vitest';
import type { History, Response, SimEvent, Snapshot } from '../src/protocol.ts';
import { SimHost, type WorldRequest } from '../src/worker/sim-host.ts';

const SEED = 20270101;
const POPULATION = 10;

let clock: number;
let sent: Response[];
let host: SimHost;

beforeEach(() => {
  // Like performance.now(): starts anywhere and has fractions.
  clock = 1234.56;
  sent = [];
  host = new SimHost({ now: () => clock, send: (response) => sent.push(response) });
});

const newWorld = { seed: SEED, population: POPULATION, content };
const start = (): void => host.run(new Simulation(newWorld), 'new');
const priority = (value: number): WorldRequest => ({
  type: 'command',
  command: { type: 'setWorkPriority', value },
});

function wakeAfter(ms: number, times = 1): void {
  for (let i = 0; i < times; i++) {
    clock += ms;
    host.wake();
  }
}

function snapshots(): Snapshot[] {
  return sent.flatMap((response) => (response.type === 'snapshot' ? [response.snapshot] : []));
}

function latest(): Snapshot {
  const snapshot = snapshots().at(-1);
  if (!snapshot) {
    throw new Error('No snapshot was sent');
  }
  return snapshot;
}

function events<T extends SimEvent['type']>(type: T): Extract<SimEvent, { type: T }>[] {
  return sent.flatMap((response) =>
    response.type === 'event' && response.event.type === type
      ? [response.event as Extract<SimEvent, { type: T }>]
      : [],
  );
}

function worldHash(): { tick: number; hash: string } {
  host.receive({ type: 'requestWorldHash' });
  const response = sent.at(-1);
  if (response?.type !== 'worldHash') {
    throw new Error('No world hash was sent');
  }
  return { tick: response.tick, hash: response.hash };
}

describe('starting', () => {
  it('announces the world and sends a first snapshot', () => {
    start();
    expect(events('ready')).toEqual([
      { type: 'ready', seed: SEED, ticksPerSecond: 10, origin: 'new', skipped: [] },
    ]);
    expect(latest()).toMatchObject({ tick: 0, paused: false, workPriority: 50 });
    expect(latest().people.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('does nothing when woken before the start, and does not count that time', () => {
    wakeAfter(5000);
    expect(sent).toEqual([]);
    start();
    wakeAfter(100);
    expect(latest().tick).toBe(1);
  });

  it('refuses requests while no world is running', () => {
    expect(() => host.receive({ type: 'pause' })).toThrow('No world is running');
    start();
    host.stop();
    expect(() => host.receive({ type: 'pause' })).toThrow('No world is running');
  });

  it('replaces a running world, and announces only the orders of the new one', () => {
    start();
    host.receive(priority(70));
    wakeAfter(100, 5);
    host.receive({ type: 'exportSave' });
    const exported = sent.at(-1);
    if (exported?.type !== 'saveExported') {
      throw new Error('No save was exported');
    }
    clock += 700;
    sent.length = 0;
    host.run(new Simulation({ save: exported.save, content }), 'import');
    expect(latest()).toMatchObject({ tick: 5, paused: true, workPriority: 70 });
    host.receive({ type: 'play' });
    host.receive(priority(30));
    wakeAfter(100);
    expect(latest().tick).toBe(6);
    expect(events('commandApplied')).toMatchObject([{ tick: 5, command: { value: 30 } }]);
  });
});

describe('works', () => {
  it('are offered with whoever could take charge, and a refusal says why', () => {
    const simulation = new Simulation({ ...newWorld, treasury: 200 });
    const [plot] = simulation.world.plots;
    Object.assign(plot ?? {}, { zoneId: 'zone.market', buildingId: 'building.tavern' });
    host.run(simulation, 'new');
    const [shown, empty] = latest().village.plots;
    expect(shown).toMatchObject({ level: 1, wear: 0, moduleIds: [], upkeep: 2 });
    expect(shown?.works.map(({ moduleId }) => moduleId)).toEqual([null, 'module.brawl_pit', 'module.watch_lantern']);
    expect(shown?.works[0]?.candidates.length).toBeGreaterThan(0);
    expect(empty).toMatchObject({ upkeep: 0, works: [] });

    host.receive({ type: 'command', command: { type: 'queueUpgrade', plotId: 2, personId: 1 } });
    wakeAfter(100);
    expect(events('commandRejected')).toMatchObject([{ reason: 'no_building' }]);
  });
});

describe('time', () => {
  it('follows elapsed time, however uneven the wake-ups are', () => {
    start();
    for (let i = 0; i < 100; i++) {
      wakeAfter(i % 2 === 0 ? 16.7 : 83.4);
    }
    // 50 * 16.7 + 50 * 83.4 = 5005 ms
    expect(latest().tick).toBe(50);
  });

  it('sends nothing when no tick was due', () => {
    start();
    const before = sent.length;
    wakeAfter(40);
    expect(sent).toHaveLength(before);
  });

  it('keeps up when a background tab is woken only once per second', () => {
    start();
    wakeAfter(1000, 60);
    expect(latest().tick).toBe(600);
  });

  it('runs slower, never in a burst, when wake-ups are more than a second apart', () => {
    start();
    wakeAfter(1500, 60);
    // 90 seconds passed; each wake-up may run one second at most.
    expect(latest().tick).toBe(600);
  });

  it('drops the time a tab was frozen or the computer slept', () => {
    start();
    wakeAfter(8 * 60 * 60 * 1000);
    expect(latest().tick).toBe(10);
    wakeAfter(100);
    expect(latest().tick).toBe(11);
  });
});

describe('pause', () => {
  it('runs no ticks while paused and does not owe them afterwards', () => {
    start();
    wakeAfter(100, 5);
    host.receive({ type: 'pause' });
    expect(latest().paused).toBe(true);
    wakeAfter(100, 50);
    clock += 90;
    host.receive({ type: 'play' });
    expect(latest()).toMatchObject({ paused: false, tick: 5 });
    wakeAfter(100);
    expect(latest().tick).toBe(6);
  });

  it('still counts the time between the last wake-up and the pause', () => {
    start();
    clock += 200;
    host.receive({ type: 'pause' });
    expect(latest()).toMatchObject({ paused: true, tick: 2 });
  });

  it('holds commands given while paused, then applies them in order on the first tick', () => {
    start();
    wakeAfter(100, 3);
    host.receive({ type: 'pause' });
    host.receive(priority(80));
    host.receive(priority(20));
    wakeAfter(100, 10);
    expect(latest()).toMatchObject({ workPriority: 50, pendingCommandCount: 2 });
    expect(events('commandApplied')).toEqual([]);

    host.receive({ type: 'play' });
    wakeAfter(100);
    expect(latest()).toMatchObject({ tick: 4, workPriority: 20, pendingCommandCount: 0 });
    expect(events('commandApplied')).toEqual([
      { type: 'commandApplied', tick: 3, command: { type: 'setWorkPriority', value: 80 } },
      { type: 'commandApplied', tick: 3, command: { type: 'setWorkPriority', value: 20 } },
    ]);
  });
});

describe('protocol', () => {
  it('reports an invalid command and keeps running', () => {
    start();
    host.receive(priority(101));
    expect(events('commandRejected')).toMatchObject([
      { command: { value: 101 }, reason: 'invalid_command' },
    ]);
    wakeAfter(100);
    expect(latest()).toMatchObject({ tick: 1, workPriority: 50, pendingCommandCount: 0 });
  });

  it('names orders that had become impossible when their turn came', () => {
    start();
    host.receive({ type: 'pause' });
    host.receive({ type: 'command', command: { type: 'dismiss', personId: 2 } });
    host.receive({ type: 'command', command: { type: 'dismiss', personId: 2 } });
    expect(events('commandRejected')).toEqual([]);
    host.receive({ type: 'play' });
    wakeAfter(100);
    expect(events('commandApplied')).toHaveLength(1);
    expect(events('commandRejected')).toMatchObject([
      { command: { type: 'dismiss', personId: 2 }, reason: 'no_office' },
    ]);
    host.receive({ type: 'inspect', personId: 3 });
    expect(latest().inspected).toMatchObject({
      purse: 0,
      appointment: { appointedById: 1, appointmentDepth: 1, loyalty: 50, budgetCap: 0 },
    });
  });

  it('sends only data that postMessage can copy', () => {
    start();
    host.receive(priority(70));
    wakeAfter(1000, 60);
    worldHash();
    expect(structuredClone(sent)).toEqual(sent);
  });

  it('cannot be changed through a snapshot', () => {
    start();
    wakeAfter(100);
    const { hash } = worldHash();
    const { people } = latest();
    Object.assign(latest(), { workPriority: 99 });
    for (const person of people) {
      Object.assign(person, { activityId: null });
    }
    Object.assign(people, { length: 0 });
    expect(worldHash().hash).toBe(hash);
  });

  it('reports activity changes that match the snapshots', () => {
    start();
    wakeAfter(100);
    const shown = new Map(latest().people.map(({ id, activityId }) => [id, activityId]));
    wakeAfter(100, 1000);
    const changes = events('activityChanged');
    expect(changes.length).toBeGreaterThan(20);
    for (const { personId, from, to } of changes) {
      expect(shown.get(personId)).toBe(from);
      expect(to).not.toBe(from);
      shown.set(personId, to);
    }
    expect([...shown]).toEqual(latest().people.map(({ id, activityId }) => [id, activityId]));
  });
});

describe('inspecting a person', () => {
  it('adds their details to this and every later snapshot, also while paused', () => {
    start();
    wakeAfter(100);
    expect(latest().inspected).toBeNull();
    host.receive({ type: 'pause' });
    host.receive({ type: 'inspect', personId: 3 });
    expect(latest()).toMatchObject({
      paused: true,
      inspected: {
        id: 3,
        traits: ['trait.hearty_eater'],
        routineId: 'routine.village_day',
        memories: [{ tick: 0, code: 'appointed', personId: 2 }],
        appointment: { jobId: 'job.farmhand', appointedById: 2, appointmentDepth: 2, mandateScope: 'self' },
        patrons: [{ personId: 2 }, { personId: 1, appointedById: null }],
        appointeeIds: [],
      },
    });
    expect(latest().inspected?.reasons.length).toBeGreaterThan(0);

    host.receive({ type: 'inspect', personId: 1 });
    expect(latest().inspected).toMatchObject({ id: 1, patrons: [], appointeeIds: [2] });
    host.receive({ type: 'inspect', personId: null });
    expect(latest().inspected).toBeNull();
  });

  it('shows nothing for someone unknown, and ends when another world starts', () => {
    start();
    host.receive({ type: 'inspect', personId: 99 });
    expect(latest().inspected).toBeNull();
    host.receive({ type: 'inspect', personId: 7 });
    expect(latest().inspected).toMatchObject({ id: 7, appointment: null, patrons: [], appointeeIds: [] });
    start();
    expect(latest().inspected).toBeNull();
  });

  it('changes nothing in the world, whatever happens to the copy', () => {
    start();
    wakeAfter(1000, 60);
    const { hash } = worldHash();
    host.receive({ type: 'inspect', personId: 2 });
    const copy = latest().inspected;
    expect(copy?.memories.length).toBeGreaterThan(0);
    for (const part of [copy?.needs, copy?.reasons, copy?.memories, copy?.relationships, copy?.patrons]) {
      for (const key of Object.keys(part ?? {})) {
        Reflect.deleteProperty(part ?? {}, key);
      }
    }
    Object.assign(copy?.appointment ?? {}, { appointedById: 9 });
    expect(worldHash().hash).toBe(hash);
    expect(structuredClone(sent)).toEqual(sent);
  });
});

describe('determinism', () => {
  it('ends in the same world as a headless replay, whatever the wake-up pattern', () => {
    start();
    wakeAfter(50, 101);
    host.receive(priority(90));
    wakeAfter(1000, 30);
    host.receive({ type: 'pause' });
    host.receive(priority(5));
    wakeAfter(50, 40);
    host.receive({ type: 'play' });
    wakeAfter(16.7, 2000);

    const { tick, hash } = worldHash();
    const log = events('commandApplied').map((event) => ({
      tick: event.tick,
      command: event.command,
    }));
    expect(log).toHaveLength(2);
    expect(replay(newWorld, log, tick).hash()).toBe(hash);
    expect(new Simulation(newWorld).hash()).not.toBe(hash);
  });
});

describe('bounties', () => {
  const rich = { ...newWorld, treasury: 200 };
  const post: WorldRequest = {
    type: 'command',
    command: { type: 'postBounty', dungeonId: 'dungeon.thornwald_cellar', reward: 50, minPartySize: 1 },
  };

  it('appear in snapshots, and news of the expedition arrives once, in order', () => {
    host.run(new Simulation(rich), 'new');
    expect(latest()).toMatchObject({
      treasury: 200,
      stock: {},
      dungeonPressure: { 'dungeon.thornwald_cellar': 0 },
      bounties: [],
    });
    host.receive(post);
    wakeAfter(100);
    expect(latest()).toMatchObject({ treasury: 150, bounties: [{ id: 1, reward: 50, minPartySize: 1 }] });

    for (let i = 0; i < 300 && events('expedition').length < 2; i++) {
      wakeAfter(1000);
      const [bounty] = latest().bounties;
      if (bounty?.expedition) {
        for (const id of bounty.partyIds) {
          expect(latest().people[id - 1]?.activityId).toBe('activity.expedition');
        }
      }
    }
    const news = events('expedition').map(({ report }) => report);
    expect(news.map(({ type }) => type)).toEqual(['departed', 'returned']);
    expect(news[0]?.partyIds).toEqual(news[1]?.partyIds);
  });

  it('do not bring back old news when another world starts', () => {
    host.run(new Simulation(rich), 'new');
    host.receive(post);
    wakeAfter(1000, 100);
    expect(events('expedition').length).toBeGreaterThan(0);
    host.receive({ type: 'exportSave' });
    const exported = sent.at(-1);
    if (exported?.type !== 'saveExported') {
      throw new Error('No save was exported');
    }
    sent.length = 0;
    host.run(new Simulation({ save: exported.save, content }), 'import');
    host.receive({ type: 'play' });
    wakeAfter(100);
    expect(events('expedition')).toEqual([]);
  });
});

describe('the market', () => {
  it('is in every snapshot, and news of crafts and caravans arrives once, in order', () => {
    const stock = { 'item.hide': 20, 'item.iron_blade': 4 };
    const simulation = new Simulation({ ...newWorld, treasury: 100, stock });
    host.run(simulation, 'new');
    expect(latest().market).toMatchObject({
      prices: { 'item.hide': 2, 'item.iron_blade': 30 },
      history: { 'item.hide': [2] },
      nextCaravanTick: 2400,
      lastVisit: null,
    });
    wakeAfter(1000, 245);
    const news = events('economy').map(({ report }) => report);
    expect(news).toEqual(simulation.economyReports);
    expect(new Set(news.map(({ type }) => type))).toEqual(new Set(['crafted', 'caravan']));
    expect(latest().market).toEqual({
      prices: simulation.world.marketPrice,
      history: simulation.world.priceHistory,
      nextCaravanTick: 4800,
      lastVisit: simulation.world.lastCaravanVisit,
    });
  });

  it('tells the inspector what someone could make', () => {
    host.run(new Simulation({ ...newWorld, stock: { 'item.hide': 20 } }), 'new');
    host.receive({ type: 'inspect', personId: 3 });
    expect(latest().inspected?.crafting).toEqual([
      { recipeId: 'recipe.dismantle_blade', blockedBy: 'wrong_job' },
      { recipeId: 'recipe.forge_blade', blockedBy: 'wrong_job' },
      { recipeId: 'recipe.smelt_ingot', blockedBy: 'no_materials' },
      { recipeId: 'recipe.tan_leather', blockedBy: null },
    ]);
  });
});

describe('the village', () => {
  it('is in every snapshot as IDs and numbers, and its news is sent once', () => {
    const simulation = new Simulation({ ...newWorld, treasury: 100 });
    host.run(simulation, 'new');
    const { village } = latest();
    expect(village).toMatchObject({ tierId: 'tier.hamlet', population: 10, beds: 12, buildings: 1, projects: [] });
    expect(village.plots).toHaveLength(20);
    expect(village.plots[7]).toMatchObject({ id: 8, x: 2, y: 1, buildingId: 'building.longhouse', roadTo: [7, 9, 13] });

    host.receive({ type: 'command', command: { type: 'setZone', plotId: 7, zoneId: 'zone.housing' } });
    host.receive({ type: 'command', command: { type: 'queueBuild', plotId: 7, buildingId: 'building.well' } });
    wakeAfter(100);
    expect(latest()).toMatchObject({
      treasury: 85,
      village: { projects: [{ plotId: 7, buildingId: 'building.well', workTicks: 300 }] },
    });
    wakeAfter(1000, 400);
    expect(latest().village).toMatchObject({ beds: 12, buildings: 2, projects: [] });
    const news = events('district').map(({ report }) => report);
    expect(news).toEqual(simulation.districtReports);
    expect(news).toContainEqual(expect.objectContaining({ type: 'built', plotId: 7 }));
    expect(news.some(({ type }) => type === 'event')).toBe(true);
    // Everyone who came has a row as well.
    expect(latest().people).toHaveLength(simulation.world.people.length);
  });
});

describe('the history', () => {
  const histories = (): History[] =>
    sent.flatMap((response) => (response.type === 'history' ? [response.history] : []));

  it('is sent at the start and then only when something was added, right before a snapshot', () => {
    const simulation = new Simulation({ ...newWorld, treasury: 200 });
    host.run(simulation, 'new');
    expect(histories()).toEqual([{ chronicle: [], archive: [] }]);
    host.receive({ type: 'command', command: { type: 'setZone', plotId: 7, zoneId: 'zone.housing' } });
    host.receive({ type: 'command', command: { type: 'queueBuild', plotId: 7, buildingId: 'building.well' } });
    wakeAfter(1000, 400);
    expect(histories().at(-1)?.chronicle).toEqual(simulation.world.chronicle);
    expect(histories().at(-1)?.chronicle).toContainEqual(
      expect.objectContaining({ code: 'building_completed', contentId: 'building.well', value: 7 }),
    );
    expect(histories().length).toBeLessThanOrEqual(simulation.world.chronicle.length + 1);
    sent.forEach((response, index) => {
      if (response.type === 'history') {
        expect(sent[index + 1]?.type).toBe('snapshot');
      }
    });
    expect(structuredClone(sent)).toEqual(sent);
  });

  it('takes the dead off the list without mixing up the others, and keeps their gift to itself', () => {
    const simulation = new Simulation(newWorld);
    host.run(simulation, 'new');
    wakeAfter(100);
    const world = simulation.world as WorldState;
    const [, , wat] = world.people;
    Object.assign(wat ?? {}, { alive: false, diedTick: 0, giftId: 'gift.iron_gut', perkIds: ['perk.rat_slayer'] });
    host.receive({ type: 'inspect', personId: 3 });
    expect(latest().inspected).toMatchObject({ giftId: null, perkIds: ['perk.rat_slayer'] });
    // Nobody lost their job or company properly here, so the day passes at once.
    world.appointments.splice(0);
    for (const person of world.people) {
      Object.assign(person, { companionId: null, activityId: null, ticksRemaining: 0, reasons: [], recipeId: null });
    }
    world.tick = 2400;
    sent.length = 0;
    wakeAfter(100, 3);
    expect(latest().people.map(({ id }) => id)).toEqual([1, 2, 4, 5, 6, 7, 8, 9, 10]);
    expect(latest().inspected).toBeNull();
    const [departed] = histories().at(-1)?.archive ?? [];
    expect(departed).toMatchObject({ id: 3, name: 'Wat', perkIds: ['perk.rat_slayer'] });
    expect(departed).not.toHaveProperty('giftId');
    const shown = new Map(latest().people.map(({ id, activityId }) => [id, activityId]));
    sent.length = 0;
    wakeAfter(100, 200);
    for (const { personId, from, to } of events('activityChanged')) {
      expect(shown.get(personId)).toBe(from);
      shown.set(personId, to);
    }
  });
});

describe('inspecting what people can do', () => {
  it('shows values and never how far someone can get', () => {
    const simulation = new Simulation(newWorld);
    host.run(simulation, 'new');
    host.receive({ type: 'inspect', personId: 2 });
    const { inspected } = latest();
    const berta = simulation.world.people[1];
    expect(inspected).toMatchObject({
      joinedTick: 0,
      level: { value: 1, xp: 0, xpCost: simulation.xpCost(1) },
      derivedStats: simulation.derivedStats(2),
    });
    expect(inspected?.skills['skill.carpentry']).toBe(berta?.skills['skill.carpentry']?.value);
    expect(Object.keys(inspected?.stats ?? {})).toHaveLength(5);
    expect(JSON.stringify(sent)).not.toContain('potential');
  });
});
