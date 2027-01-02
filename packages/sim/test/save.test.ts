import { readFileSync } from 'node:fs';
import { content as gameContent } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { canonicalize, hashState } from '../src/hash.ts';
import { coinsInEscrow, coinsInProjects, replay, SAVE_VERSION, SaveError, Simulation } from '../src/index.ts';
import { createRngStream } from '../src/rng.ts';
import { fixtureContent, options, runTicks } from './fixture.ts';

const content = fixtureContent;
const richOptions = { ...options, treasury: 120, stock: { 'item.turnip': 7 } };

const VERSION_7_PERSON_FIELDS = [
  'level', 'stats', 'skills', 'potential', 'giftId', 'giftRevealed', 'fatalReadyTick', 'perkIds', 'deeds',
  'joinedTick', 'diedTick', 'lastJobId',
];

const readFixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

/** Saved mid-pause at tick 300 with two commands still waiting. */
function pausedWithCommands(): Simulation {
  const simulation = new Simulation(richOptions);
  runTicks(simulation, 300);
  simulation.pause();
  simulation.enqueue({ type: 'setWorkPriority', value: 20 });
  simulation.enqueue({ type: 'setWorkPriority', value: 95 });
  return simulation;
}

interface Envelope {
  version: number;
  checksum: string;
  data: {
    world: Record<string, unknown> & {
      people: Record<string, unknown>[];
      appointments: Record<string, unknown>[];
    };
    pendingCommands: unknown[];
  };
}

/** The first person in a save, as loose data that a test may damage. */
function first({ data }: Envelope): Record<string, unknown> {
  const [person] = data.world.people;
  if (!person) {
    throw new Error('The save has no people');
  }
  return person;
}

/** Changes a save and gives it a matching checksum, so only later checks can reject it. */
function rewrite(save: string, change: (envelope: Envelope) => void): string {
  const envelope = JSON.parse(save) as Envelope;
  change(envelope);
  const { version, data } = envelope;
  return canonicalize({ ...envelope, checksum: hashState({ version, data }) });
}

function rejection(save: string): unknown {
  try {
    new Simulation({ save, content });
  } catch (error) {
    expect(error).toBeInstanceOf(SaveError);
    return (error as SaveError).reason;
  }
  return 'accepted';
}

describe('saving and loading', () => {
  it('continues to the same hash as the run that was never interrupted', () => {
    const original = pausedWithCommands();
    const loaded = new Simulation({ save: original.exportSave(), content });
    expect(loaded.hash()).toBe(original.hash());

    for (const simulation of [original, loaded]) {
      simulation.resume();
      runTicks(simulation, 700);
    }
    expect(loaded.hash()).toBe(original.hash());
    expect(loaded.commandLog).toEqual(original.commandLog);
  });

  it('keeps commands that were waiting, in order', () => {
    const loaded = new Simulation({ save: pausedWithCommands().exportSave(), content });
    expect(loaded.pendingCommandCount).toBe(2);
    loaded.resume();
    runTicks(loaded, 1);
    expect(loaded.commandLog).toEqual([
      { tick: 300, command: { type: 'setWorkPriority', value: 20 } },
      { tick: 300, command: { type: 'setWorkPriority', value: 95 } },
    ]);
  });

  it('starts paused and owes no time', () => {
    const running = new Simulation(options);
    running.advance(250);
    const loaded = new Simulation({ save: running.exportSave(), content });
    expect(loaded.paused).toBe(true);
    expect(loaded.advance(60_000)).toBe(0);
    loaded.resume();
    expect(loaded.advance(99)).toBe(0);
    expect(loaded.advance(1)).toBe(1);
  });

  it('is a snapshot that later ticks do not change', () => {
    const simulation = new Simulation(options);
    const save = simulation.exportSave();
    const hash = simulation.hash();
    runTicks(simulation, 50);
    expect(new Simulation({ save, content }).hash()).toBe(hash);
  });

  it('replays from a save to the same hash without applying waiting commands twice', () => {
    const save = pausedWithCommands().exportSave();
    const loaded = new Simulation({ save, content });
    loaded.resume();
    runTicks(loaded, 100);
    loaded.enqueue({ type: 'setWorkPriority', value: 5 });
    runTicks(loaded, 600);

    const replayed = replay({ save, content }, loaded.commandLog, loaded.world.tick);
    expect(replayed.hash()).toBe(loaded.hash());
    expect(replayed.commandLog).toEqual(loaded.commandLog);
  });
});

describe('waiting orders about appointments', () => {
  const mandate = { mandateScope: 'crew', budgetCap: 4, riskTolerance: 2 } as const;

  it('survive saving and apply in order after loading', () => {
    const simulation = new Simulation(richOptions);
    simulation.pause();
    simulation.enqueue({ type: 'dismiss', personId: 1 });
    simulation.enqueue({ type: 'appoint', personId: 5, jobId: 'job.chief', ...mandate });
    simulation.enqueue({ type: 'updateMandate', personId: 2, ...mandate });
    const save = simulation.exportSave();
    const loaded = new Simulation({ save, content });
    expect(loaded.exportSave()).toBe(save);
    loaded.resume();
    runTicks(loaded, 1);
    expect(loaded.commandLog.map(({ command, rejected }) => [command.type, rejected])).toEqual([
      ['dismiss', undefined],
      ['appoint', undefined],
      ['updateMandate', undefined],
    ]);
    expect(loaded.world.appointments.map(({ personId }) => personId)).toEqual([2, 3, 5]);
  });

  it('for a job that content has since lost are refused, and a replay agrees', () => {
    const simulation = new Simulation(richOptions);
    simulation.pause();
    simulation.enqueue({ type: 'appoint', personId: 5, jobId: 'job.chief', ...mandate });
    const save = simulation.exportSave();
    const changed = { ...content, jobs: content.jobs.filter(({ id }) => id !== 'job.chief') };
    const loaded = new Simulation({ save, content: changed });
    loaded.resume();
    runTicks(loaded, 50);
    expect(loaded.commandLog).toMatchObject([{ tick: 0, rejected: 'unknown_job' }]);
    expect(replay({ save, content: changed }, loaded.commandLog, 50).hash()).toBe(loaded.hash());
  });
});

describe('save text', () => {
  it('is canonical: the same state always gives identical text', () => {
    const save = pausedWithCommands().exportSave();
    expect(new Simulation({ save, content }).exportSave()).toBe(save);
    expect(canonicalize(JSON.parse(save))).toBe(save);
  });

  it('loads after reformatting, key reordering and an added byte order mark', () => {
    const save = pausedWithCommands().exportSave();
    const { data, checksum, version, format } = JSON.parse(save);
    const world = Object.fromEntries(Object.entries(data.world).reverse());
    const edited = JSON.stringify({ version, format, data: { ...data, world }, checksum }, null, 2);
    expect(new Simulation({ save: `\uFEFF${edited}\r\n`, content }).exportSave()).toBe(save);
  });

  it('is refused for a broken world, so an unloadable save is never written', () => {
    const simulation = new Simulation(richOptions);
    (simulation.world as { treasury: number }).treasury = -1;
    expect(() => simulation.exportSave()).toThrow(SaveError);
  });

  it('carries the current version', () => {
    expect(JSON.parse(new Simulation(options).exportSave()).version).toBe(SAVE_VERSION);
  });
});

describe('rejected saves', () => {
  const save = pausedWithCommands().exportSave();
  const treasury = /"treasury":(\d+)/;
  const appoint = {
    type: 'appoint',
    personId: 5,
    jobId: 'job.helper',
    mandateScope: 'self',
    budgetCap: 0,
    riskTolerance: 1,
  };
  const plot = { id: 1, x: 0, y: 0, zoneId: null, buildingId: null, level: 1, moduleIds: [], wear: 0, roadTo: [], riverTo: [] };
  const project = { plotId: 1, kind: 'build', moduleId: null, overseerId: null, buildingId: 'building.hut', coins: 5, goods: {}, workDone: 0, workTicks: 9 };
  const standing = { ...plot, zoneId: 'zone.home', buildingId: 'building.hut' };
  const firstRole = ({ data }: Envelope): Record<string, unknown> => data.world.appointments[0] ?? {};

  it.each([
    ['empty text', ''],
    ['a truncated file', save.slice(0, -10)],
    ['JSON that is not an object', 'null'],
    ['JSON from something else', '{"version":1}'],
    ['a missing version', save.replace(`"version":${SAVE_VERSION}`, '"v":1')],
    ['a negative version', rewrite(save, (envelope) => (envelope.version = -1))],
  ])('%s is not a save', (_, text) => {
    expect(rejection(text)).toBe('not-a-save');
  });

  it('a newer version is named as such, whatever its contents', () => {
    const newer = JSON.stringify({ ...JSON.parse(save), version: SAVE_VERSION + 1, data: 0.5 });
    expect(rejection(newer)).toBe('newer-version');
  });

  it.each([
    ['a changed value', save.replace(treasury, '"treasury":1$1')],
    ['a dropped command', save.replace('{"type":"setWorkPriority","value":20},', '')],
    ['a fractional number', save.replace(treasury, '"treasury":1.5')],
    ['a relabelled version', save.replace(`"version":${SAVE_VERSION}`, '"version":0')],
  ])('%s fails the checksum', (_, text) => {
    expect(text).not.toBe(save);
    expect(rejection(text)).toBe('checksum-mismatch');
  });

  it.each<[string, (envelope: Envelope) => void]>([
    ['missing world', ({ data }) => Reflect.deleteProperty(data, 'world')],
    ['a missing field', ({ data }) => Reflect.deleteProperty(data.world, 'tick')],
    ['an unknown field', ({ data }) => (data.world.weather = 1)],
    ['a negative treasury', ({ data }) => (data.world.treasury = -1)],
    ['negative stock', ({ data }) => (data.world.stock = { 'item.turnip': -1 })],
    ['stock that is not an item', ({ data }) => (data.world.stock = { turnip: 1 })],
    ['a text number', ({ data }) => (data.world.tick = '300')],
    ['a broken random stream', ({ data }) => Object.assign(data.world.rng ?? {}, { mind: [1, 2, 3] })],
    ['a duplicate person ID', (e) => e.data.world.people.unshift(first(e))],
    ['a missing mind', (e) => Reflect.deleteProperty(first(e), 'memories')],
    ['an empty name', (e) => (first(e).name = ' ')],
    ['a missing ceiling', (e) => Reflect.deleteProperty(first(e), 'potential')],
    ['a skill of 0', (e) => (first(e).skills = { 'skill.any': { value: 0, xp: 0 } })],
    ['a dead person without a date', (e) => Object.assign(first(e), { diedTick: 3 })],
    ['a reused person ID', ({ data }) => (data.world.nextPersonId = 3)],
    ['an archive that is not a list', ({ data }) => (data.world.archive = {})],
    ['an unknown milestone', ({ data }) => (data.world.chronicle = [{ tick: 1, code: 'party', personId: null, contentId: null, value: 0 }])],
    ['a milestone about nobody', ({ data }) => (data.world.chronicle = [{ tick: 1, code: 'perk_earned', personId: 99, contentId: null, value: 0 }])],
    ['a need beyond its limit', (e) => (first(e).needs = { 'need.sleep': 10_001 })],
    ['a feeling beyond its limit', (e) => (first(e).relationships = [{ personId: 2, feeling: 101 }])],
    ['a feeling about nobody', (e) => (first(e).relationships = [{ personId: 99, feeling: 1 }])],
    ['a feeling about oneself', (e) => (first(e).relationships = [{ personId: 1, feeling: 1 }])],
    ['an unknown companion', (e) => (first(e).companionId = 99)],
    ['an unknown memory', (e) => (first(e).memories = [{ tick: 1, code: 'dreamt', personId: 2 }])],
    [
      'too many memories',
      (e) => (first(e).memories = Array(13).fill({ tick: 1, code: 'quarrel', personId: 2 })),
    ],
    [
      'an unknown reason',
      (e) => (first(e).reasons = [{ code: 'whim', contentId: null, personId: null, points: 1 }]),
    ],
    ['a broken chain of office', ({ data }) => data.world.appointments.shift()],
    ['an unknown mandate', ({ data }) => Object.assign(data.world.appointments[0] ?? {}, { mandateScope: 'x' })],
    ['a price of 0', ({ data }) => (data.world.marketPrice = { 'item.turnip': 0 })],
    ['too many prices', ({ data }) => (data.world.priceHistory = { 'item.turnip': Array(25).fill(4) })],
    ['a caravan in debt', ({ data }) => (data.world.caravanReserve = -1)],
    ['a visit without a tick', ({ data }) => (data.world.lastCaravanVisit = { bought: {}, sold: {} })],
    ['an unknown kind of zone', ({ data }) => (data.world.plots = [{ ...plot, zoneId: 'meadow' }])],
    ['a building without a zone', ({ data }) => (data.world.plots = [{ ...plot, buildingId: 'building.hut' }])],
    ['a building of level 0', ({ data }) => (data.world.plots = [{ ...plot, level: 0 }])],
    ['a building above the highest level', ({ data }) => (data.world.plots = [{ ...plot, zoneId: 'zone.home', buildingId: 'building.hut', level: 6 }])],
    ['a level without a building', ({ data }) => (data.world.plots = [{ ...plot, level: 2 }])],
    ['a module without a building', ({ data }) => (data.world.plots = [{ ...plot, moduleIds: ['module.oven'] }])],
    ['the same module twice', ({ data }) => (data.world.plots = [{ ...plot, zoneId: 'zone.home', buildingId: 'building.hut', moduleIds: ['module.oven', 'module.oven'] }])],
    ['a road to nowhere', ({ data }) => (data.world.plots = [{ ...plot, roadTo: [2] }])],
    ['a project nowhere', ({ data }) => (data.world.projects = [{ ...project, plotId: 2 }])],
    ['a project on a plot without a zone', ({ data }) => (data.world.projects = [project])],
    ['a project on a plot without a building', ({ data }) => Object.assign(data.world, { plots: [{ ...plot, zoneId: 'zone.home' }], projects: [{ ...project, kind: 'upgrade', overseerId: 1 }] })],
    ['works that nobody is in charge of', ({ data }) => Object.assign(data.world, { plots: [standing], projects: [{ ...project, kind: 'upgrade' }] })],
    ['works under someone without a job', ({ data }) => Object.assign(data.world, { plots: [standing], projects: [{ ...project, kind: 'upgrade', overseerId: 7 }] })],
    ['works to install nothing', ({ data }) => Object.assign(data.world, { plots: [standing], projects: [{ ...project, kind: 'module', overseerId: 1 }] })],
    ['a module that is there already', ({ data }) => Object.assign(data.world, { plots: [{ ...standing, moduleIds: ['module.oven'] }], projects: [{ ...project, kind: 'module', overseerId: 1, moduleId: 'module.oven' }] })],
    ['a level above the highest', ({ data }) => Object.assign(data.world, { plots: [{ ...standing, level: 5 }], projects: [{ ...project, kind: 'upgrade', overseerId: 1 }] })],
    ['wear beyond its limit', ({ data }) => (data.world.plots = [{ ...standing, wear: 101 }])],
    ['wear without a building', ({ data }) => (data.world.plots = [{ ...plot, wear: 5 }])],
    ['an upgrade without anyone in charge', ({ data }) => (data.pendingCommands = [{ type: 'queueUpgrade', plotId: 1 }])],
    ['a tier without a name', ({ data }) => (data.world.tierId = '')],
    ['an order to build nothing', ({ data }) => (data.pendingCommands = [{ type: 'queueBuild', plotId: 1, buildingId: null }])],
    ['an unknown kind of recipe', (e) => (first(e).recipeId = 'soup')],
    ['a negative purse', (e) => (first(e).purse = -1)],
    ['a missing purse', (e) => Reflect.deleteProperty(first(e), 'purse')],
    ['loyalty beyond its limit', (e) => (firstRole(e).loyalty = 101)],
    ['a fractional budget', (e) => (firstRole(e).budgetCap = -1)],
    ['an unknown risk tolerance', (e) => (firstRole(e).riskTolerance = 3)],
    ['an appointment order without a budget', ({ data }) => (data.pendingCommands = [{ ...appoint, budgetCap: null }])],
    ['a dismissal with extra fields', ({ data }) => (data.pendingCommands = [{ ...appoint, type: 'dismiss' }])],
    ['an unknown command', ({ data }) => (data.pendingCommands = [{ type: 'smite', value: 1 }])],
    ['an out-of-range command', ({ data }) => (data.pendingCommands = [{ type: 'setWorkPriority', value: 101 }])],
  ])('%s is invalid even with a matching checksum', (_, change) => {
    expect(rejection(rewrite(save, change))).toBe('invalid-data');
  });
});

const heldCoins = (world: Simulation['world']): number =>
  world.treasury + world.caravanReserve + coinsInEscrow(world) + coinsInProjects(world) +
  world.people.reduce((sum, { purse }) => sum + purse, 0);

describe('old saves', () => {
  // Real files, never edited: each was written by running the merged code of its batch.
  // Version 0 (commit d3c51f5) used this package's test activities and 8 people,
  // versions 1 (commit bae7b00), 2 (commit bfbfe22), 3 (commit 9edc51b), 4 (commit ea75d83)
  // 5 (commit 6a5629b), 6 (commit e5ae8e7), 7 (commit 43e87fe) and 8 (commit aa87cd5) the shipped game
  // with 10 people.
  // All have 2 orders waiting.
  const v0 = readFixture('save-v0.json');
  const v1 = readFixture('save-v1.json');
  const v2 = readFixture('save-v2.json');
  const v3 = readFixture('save-v3.json');
  const v4 = readFixture('save-v4.json');
  const v5 = readFixture('save-v5.json');
  const v6 = readFixture('save-v6.json');
  const v7 = readFixture('save-v7.json');
  const v8 = readFixture('save-v8.json');
  const v9 = readFixture('save-v9.json');
  const v0Content = { ...gameContent, activities: fixtureContent.activities };
  const cases = [
    { version: 0, save: v0, content: v0Content, migratedHash: '2dae65bc820261c3', hashInVersion9: '2dae65bc820261c3', hashInVersion8: '1275acb20f8d8f7e', hashInVersion7: '63e0c816ae833098', hashInVersion6: 'd78a77999479dca8', hashInVersion5: '9904f0c30ee91b83', hashInVersion4: '2e28ab889eadc450', hashInVersion3: '1b88a4daa6db1aef', hashInVersion2: '95d1b00b619b51c9' },
    { version: 1, save: v1, content: gameContent, migratedHash: 'aa8240b763331a09', hashInVersion9: 'aa8240b763331a09', hashInVersion8: '472e99bb1b0761d8', hashInVersion7: '1793f0ceb022a4ca', hashInVersion6: '8d3ebfee5d9f95d2', hashInVersion5: 'ca3738760a93128a', hashInVersion4: 'c791e844d6e8d8fa', hashInVersion3: '90d91fd25bfb1686', hashInVersion2: 'bac29e3148655411' },
    { version: 2, save: v2, content: gameContent, migratedHash: '23c41717abd798eb', hashInVersion9: '23c41717abd798eb', hashInVersion8: 'e439c5d0c500f92a', hashInVersion7: 'e86efb84bb6ac314', hashInVersion6: 'cfc386164272f37c', hashInVersion5: 'd914d09f33b8e7c8', hashInVersion4: 'd4b09ab72919881b', hashInVersion3: '7d85d6c30daf449d', hashInVersion2: '8b782bceeea9da77' },
    { version: 3, save: v3, content: gameContent, migratedHash: '44464ac38ede9953', hashInVersion9: '44464ac38ede9953', hashInVersion8: 'a253e39970b7c4b1', hashInVersion7: '06e82b320c7b4d44', hashInVersion6: '0e68382655ddf013', hashInVersion5: 'fec3570cd953e4d8', hashInVersion4: 'ebec0ba1f12bf003', hashInVersion3: 'a675b7e0cd9a7e4a', hashInVersion2: null },
    { version: 4, save: v4, content: gameContent, migratedHash: 'b0e8fc596d4cebac', hashInVersion9: 'b0e8fc596d4cebac', hashInVersion8: '75feccb87bbe9def', hashInVersion7: '3b7ee0f7b81c2edb', hashInVersion6: '2dd711d1160055be', hashInVersion5: '0a5ac18412d0b7fb', hashInVersion4: 'fd4dd4d48986019b', hashInVersion3: null, hashInVersion2: null },
    { version: 5, save: v5, content: gameContent, migratedHash: '181b649c7302080b', hashInVersion9: '181b649c7302080b', hashInVersion8: 'c30ab27ab3714e74', hashInVersion7: 'cb2b06eb38348dec', hashInVersion6: '709df51b3712ebcb', hashInVersion5: 'cfa9e337e7f07c9d', hashInVersion4: null, hashInVersion3: null, hashInVersion2: null },
    { version: 6, save: v6, content: gameContent, migratedHash: 'bdc062e1b372d231', hashInVersion9: 'bfd4019267210e92', hashInVersion8: '3b0e210acf68fa17', hashInVersion7: '59309ee2eeb6f5a8', hashInVersion6: '5184cb5507e12542', hashInVersion5: null, hashInVersion4: null, hashInVersion3: null, hashInVersion2: null },
    { version: 7, save: v7, content: gameContent, migratedHash: '4532920fdb47797d', hashInVersion9: '1e80240fee417b6f', hashInVersion8: '6f5a8d60bfcc699c', hashInVersion7: '3c32a219d67b89d5', hashInVersion6: null, hashInVersion5: null, hashInVersion4: null, hashInVersion3: null, hashInVersion2: null },
    { version: 8, save: v8, content: gameContent, migratedHash: 'f7a4bb03e9d4db02', hashInVersion9: '6ac88391b0f1f590', hashInVersion8: '325558b1049804fa', hashInVersion7: null, hashInVersion6: null, hashInVersion5: null, hashInVersion4: null, hashInVersion3: null, hashInVersion2: null },
    { version: 9, save: v9, content: gameContent, migratedHash: '6bce3f8bb2539555', hashInVersion9: '3ed7ecaaa079cab8', hashInVersion8: null, hashInVersion7: null, hashInVersion6: null, hashInVersion5: null, hashInVersion4: null, hashInVersion3: null, hashInVersion2: null },
  ];

  it('covers every version before the current one', () => {
    expect(cases.map(({ version }) => version)).toEqual([...Array(SAVE_VERSION).keys()]);
    expect(cases.map(({ save }) => JSON.parse(save).version)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  describe.each(cases)('version $version', ({ version, save, content: packed, migratedHash, hashInVersion9, hashInVersion8, hashInVersion7, hashInVersion6, hashInVersion5, hashInVersion4, hashInVersion3, hashInVersion2 }) => {
    const old = JSON.parse(save).data.world;
    const load = (): Simulation => new Simulation({ save, content: packed });

    it('keeps everything it held, and nothing has to be repaired', () => {
      const simulation = load();
      const { world } = simulation;
      expect(world).toMatchObject({
        seed: old.seed,
        tick: old.tick,
        workPriority: old.workPriority,
        people: old.people,
        appointments: old.appointments ?? world.appointments,
        rng: old.rng,
        treasury: old.treasury ?? 0,
        moneyIssued: old.moneyIssued ?? 0,
        stock: old.stock ?? {},
        ...(version >= 6 && { plots: old.plots, projects: old.projects, tierId: old.tierId, bounties: old.bounties }),
      });
      expect(simulation.repairs).toEqual([]);
      expect(simulation.pendingCommandCount).toBe(2);
    });

    /** A world without what version 10 added. */
    const withoutSwaps = (from: Simulation): Envelope['data']['world'] & { rng: Record<string, unknown> } => {
      const world = structuredClone(from.world) as unknown as ReturnType<typeof withoutSwaps>;
      for (const project of world.projects as object[]) {
        Reflect.deleteProperty(project, 'replacesId');
      }
      return world;
    };

    it('adds to what version 9 held only that no module replaces another', () => {
      expect(load().world.projects.every(({ replacesId }) => replacesId === null)).toBe(true);
      // The hash that the released version 9 code gave this world.
      expect(hashState(withoutSwaps(load()))).toBe(hashInVersion9);
    });

    /** A world without what version 9 added. */
    const withoutWorks = (from: Simulation): ReturnType<typeof withoutSwaps> => {
      const world = withoutSwaps(from);
      for (const plot of world.plots as object[]) {
        Reflect.deleteProperty(plot, 'wear');
      }
      for (const project of world.projects as object[]) {
        for (const field of ['kind', 'moduleId', 'overseerId']) {
          Reflect.deleteProperty(project, field);
        }
      }
      Reflect.deleteProperty(world.rng, 'buildings');
      return world;
    };

    if (version < 9) {
      it('adds no wear, works that are all new buildings, and a random stream to what version 8 held, and nothing else', () => {
        const { world } = load();
        expect(world.plots.every(({ wear }) => wear === 0)).toBe(true);
        for (const project of world.projects) {
          expect(project).toMatchObject({ kind: 'build', moduleId: null, overseerId: null });
        }
        expect(world.rng.buildings).toEqual(createRngStream(old.seed, 'buildings'));
        // The hash that the released version 8 code gave this world.
        expect(hashState(withoutWorks(load()))).toBe(hashInVersion8);
      });
    }

    /** A world without what version 8 added. */
    const withoutLevels = (from: Simulation): ReturnType<typeof withoutWorks> => {
      const world = withoutWorks(from);
      for (const plot of world.plots as object[]) {
        Reflect.deleteProperty(plot, 'level');
        Reflect.deleteProperty(plot, 'moduleIds');
      }
      return world;
    };

    if (version < 8) {
      it('adds level 1 and no modules to every plot that version 7 held, and nothing else', () => {
        const { plots } = load().world;
        expect(plots.length).toBe(20);
        expect(plots.every(({ level, moduleIds }) => level === 1 && moduleIds.length === 0)).toBe(true);
        // The hash that the released version 7 code gave this world.
        expect(hashState(withoutLevels(load()))).toBe(hashInVersion7);
      });
    }

    /** The migrated world without what version 7 added. */
    const asVersion6 = (): ReturnType<typeof withoutLevels> => {
      const world = withoutLevels(load());
      for (const person of world.people) {
        for (const field of VERSION_7_PERSON_FIELDS) {
          Reflect.deleteProperty(person, field);
        }
      }
      for (const expedition of world.expeditions as object[]) {
        Reflect.deleteProperty(expedition, 'omen');
      }
      for (const field of ['nextPersonId', 'archive', 'chronicle', 'bestSkill']) {
        Reflect.deleteProperty(world, field);
      }
      Reflect.deleteProperty(world.rng, 'progression');
      return world;
    };

    if (version < 7) {
      it('adds stats, skills, ceilings and gifts from the seed to what version 6 held, and nothing else', () => {
        const { world } = load();
        expect(world).toMatchObject({ nextPersonId: old.people.length + 1, archive: [], chronicle: [] });
        const ids = (entries: readonly { id: string }[]): string[] => entries.map(({ id }) => id);
        for (const person of world.people) {
          expect(Object.keys(person.stats)).toEqual(ids(gameContent.stats));
          expect(Object.keys(person.skills)).toEqual(ids(gameContent.skills));
          expect(person).toMatchObject({ level: { value: 1, xp: 0 }, perkIds: [], deeds: {}, giftRevealed: false, lastJobId: null });
          for (const { value } of [...Object.values(person.stats), ...Object.values(person.skills)]) {
            expect(value).toBeGreaterThanOrEqual(3);
            expect(value).toBeLessThan(30);
          }
          expect(person.diedTick === null).toBe(person.alive);
        }
        // People are good at what their job is about.
        const [steward] = world.people;
        if (steward && version < 6) {
          expect(steward.skills['skill.stewardship']?.value).toBeGreaterThanOrEqual(18);
        }
        // The hash that the released version 6 code gave this world.
        expect(hashState(asVersion6())).toBe(hashInVersion6);
      });
    }

    /** The migrated world without what version 6 added. */
    const asVersion5 = (): ReturnType<typeof asVersion6> => {
      const world = asVersion6();
      for (const field of ['plots', 'projects', 'tierId']) {
        Reflect.deleteProperty(world, field);
      }
      Reflect.deleteProperty(world.rng, 'events');
      return world;
    };

    if (version < 6) {
      it('adds the land of a new world, a hamlet and nothing to build to what version 5 held, and nothing else', () => {
        const { world } = load();
        const fresh = new Simulation({ seed: 1, population: 1, content: gameContent }).world;
        expect(world.plots).toEqual(fresh.plots);
        expect(world).toMatchObject({ projects: [], tierId: 'tier.hamlet' });
        expect(world.rng.events).toEqual(createRngStream(old.seed, 'events'));
        // The hash that the released version 5 code gave this world.
        expect(hashState(asVersion5())).toBe(hashInVersion5);
      });
    }

    /** The migrated world without what version 5 added. */
    const asVersion4 = (): ReturnType<typeof asVersion5> => {
      const world = asVersion5();
      for (const person of world.people) {
        Reflect.deleteProperty(person, 'recipeId');
      }
      for (const field of ['marketPrice', 'priceHistory', 'caravanReserve', 'nextCaravanTick', 'lastCaravanVisit']) {
        Reflect.deleteProperty(world, field);
      }
      Reflect.deleteProperty(world.rng, 'caravan');
      return world;
    };

    if (version < 5) {
      it('adds base prices and a caravan that has not come yet to what version 4 held, and nothing else', () => {
        const { world } = load();
        expect(world).toMatchObject({
          marketPrice: Object.fromEntries(gameContent.items.map(({ id, basePrice }) => [id, basePrice])),
          priceHistory: Object.fromEntries(gameContent.items.map(({ id, basePrice }) => [id, [basePrice]])),
          caravanReserve: 0,
          nextCaravanTick: old.tick + 2400,
          lastCaravanVisit: null,
        });
        expect(world.people.every(({ recipeId }) => recipeId === null)).toBe(true);
        expect(world.rng.caravan).toEqual(createRngStream(old.seed, 'caravan'));
        // The hash that the released version 4 code gave this world.
        expect(hashState(asVersion4())).toBe(hashInVersion4);
      });
    }

    /** The migrated world without what version 4 added. */
    const asVersion3 = (): ReturnType<typeof asVersion4> => {
      const world = asVersion4();
      for (const person of world.people) {
        for (const field of ['alive', 'injuredTicks', 'lastRefusal']) {
          Reflect.deleteProperty(person, field);
        }
      }
      for (const field of ['dungeonPressure', 'bounties', 'nextBountyId', 'expeditions']) {
        Reflect.deleteProperty(world, field);
      }
      Reflect.deleteProperty(world.rng, 'expedition');
      return world;
    };

    if (version < 4) {
      it('adds a quiet dungeon, no bounties and everyone alive and well to what version 3 held, and nothing else', () => {
        const { world } = load();
        expect(world).toMatchObject({
          dungeonPressure: { 'dungeon.thornwald_cellar': 0 },
          bounties: [],
          nextBountyId: 1,
          expeditions: [],
        });
        for (const person of world.people) {
          expect(person).toMatchObject({ alive: true, injuredTicks: 0, lastRefusal: null });
        }
        expect(world.rng.expedition).toEqual(createRngStream(old.seed, 'expedition'));
        // The hash that the released version 3 code gave this world.
        expect(hashState(asVersion3())).toBe(hashInVersion3);
      });
    }

    if (version < 3) {
      it('adds empty purses and a default mandate to what version 2 held, and nothing else', () => {
        const world = asVersion3();
        for (const person of world.people) {
          expect(person.purse).toBe(0);
          Reflect.deleteProperty(person, 'purse');
        }
        const budgets = { village: 12, crew: 6, self: 0 };
        for (const appointment of world.appointments) {
          const { budgetCap, budgetSpent, riskTolerance, loyalty, ...rest } = appointment;
          expect({ budgetCap, budgetSpent, riskTolerance, loyalty }).toEqual({
            budgetCap: budgets[rest.mandateScope as keyof typeof budgets],
            budgetSpent: 0,
            riskTolerance: 1,
            loyalty: 50,
          });
        }
        world.appointments = world.appointments.map(
          ({ personId, jobId, appointedById, appointmentDepth, mandateScope, appointedAtTick }) => ({
            personId,
            jobId,
            appointedById,
            appointmentDepth,
            mandateScope,
            appointedAtTick,
          }),
        );
        Reflect.deleteProperty(world.rng, 'audit');
        // The hash that the released version 2 code gave this world.
        expect(hashState(world)).toBe(hashInVersion2);
      });
    }

    if (version < 2) {
      it('gives the people names, traits, routines and a chain of office', () => {
        const { people, appointments } = load().world;
        const names = ['Osric', 'Berta', 'Wat', 'Ida', 'Gerold', 'Runa', 'Tilda', 'Hob', 'Marek', 'Elsbeth'];
        expect(people.map(({ name }) => name)).toEqual(names.slice(0, people.length));
        expect(people[1]).toMatchObject({
          traits: ['trait.gruff', 'trait.hardworking'],
          routineId: 'routine.village_day',
          needs: {},
          reasons: [],
          relationships: [],
          memories: [{ tick: old.tick, code: 'appointed', personId: 1 }],
        });
        expect(
          appointments.map((a) => [a.personId, a.jobId, a.appointedById, a.appointmentDepth, a.mandateScope]),
        ).toEqual([
          [1, 'job.steward', null, 0, 'village'],
          [2, 'job.foreman', 1, 1, 'crew'],
          [3, 'job.farmhand', 2, 2, 'self'],
          [4, 'job.farmhand', 2, 2, 'self'],
          [5, 'job.guard_captain', null, 0, 'crew'],
          [6, 'job.guard', 5, 1, 'self'],
        ]);
        expect(appointments.every(({ appointedAtTick }) => appointedAtTick === old.tick)).toBe(true);
      });
    }

    if (version === 3) {
      it('keeps mandates, purses, memories and feelings from before', () => {
        const { appointments, people } = load().world;
        expect(appointments).toEqual(old.appointments);
        expect(appointments.find(({ personId }) => personId === 7)).toMatchObject({
          jobId: 'job.guard',
          budgetCap: 3,
          riskTolerance: 2,
        });
        expect(people.map(({ purse }) => purse)).toEqual([0, 8, 2, 4, 4, 6, 0, 0, 0, 0]);
        expect(people.every(({ memories, relationships }) => memories.length * relationships.length > 0)).toBe(true);
      });
    }

    if (version === 4) {
      it('keeps the dead, the injured, the party that is away, and every coin', () => {
        const { people, expeditions, bounties, appointments, moneyIssued, ...world } = load().world;
        expect(people.filter(({ alive }) => !alive).map(({ name }) => name)).toEqual(['Runa']);
        expect(people.map(({ injuredTicks }) => injuredTicks)).toEqual([0, 0, 0, 0, 0, 0, 1177, 639, 0, 0]);
        expect({ expeditions, bounties, appointments }).toEqual({
          expeditions: old.expeditions.map((entry: object) => ({ ...entry, omen: false })),
          bounties: old.bounties,
          appointments: old.appointments,
        });
        expect(expeditions).toMatchObject([{ bountyId: 7, partyIds: [2, 5], phase: 'travel' }]);
        expect(world.stock).toEqual({ 'item.hide': 8, 'item.rough_ore': 8 });
        expect(moneyIssued).toBe(old.moneyIssued);
        const held = [...people.map(({ purse }) => purse), ...bounties.map(({ reward }) => reward), world.treasury];
        expect(held.reduce((sum, coins) => sum + coins, 0)).toBe(moneyIssued);
      });
    }

    if (version === 5) {
      it('keeps work in progress, prices, the caravan, the party that is away, and every coin', () => {
        const { world } = load();
        const { plots, projects, tierId, rng, ...kept } = world;
        const { rng: oldRng, ...before } = old;
        expect([plots.length, projects, tierId]).toEqual([20, [], 'tier.hamlet']);
        expect(kept).toMatchObject(before);
        expect(rng).toMatchObject(oldRng);
        expect(kept.people.flatMap(({ name, recipeId }) => (recipeId ? [[name, recipeId]] : []))).toEqual([
          ['Berta', 'recipe.tan_leather'],
          ['Tilda', 'recipe.smelt_ingot'],
        ]);
        expect(kept).toMatchObject({ caravanReserve: 120, moneyIssued: 297, nextCaravanTick: 7200 });
        expect(kept.expeditions).toMatchObject([{ bountyId: 6, partyIds: [1, 5] }]);
        expect(kept.people[5]?.injuredTicks).toBe(764);
        const held = [...kept.people.map(({ purse }) => purse), kept.treasury, kept.caravanReserve, 25];
        expect(held.reduce((sum, coins) => sum + coins, 0)).toBe(kept.moneyIssued);
      });
    }

    if (version === 6) {
      it('keeps the village, the building in progress, the party, and every coin of the living and the dead', () => {
        const { world } = load();
        expect(world).toMatchObject({ tierId: 'tier.village', moneyIssued: 291, caravanReserve: 120, treasury: 5 });
        expect(world.projects).toMatchObject(old.projects);
        expect(world.projects).toMatchObject([{ plotId: 12, buildingId: 'building.watchtower', coins: 35, workDone: 1 }]);
        expect(world.expeditions).toMatchObject([{ bountyId: 5, partyIds: [3, 5], omen: false }]);
        const runa = world.people.find(({ name }) => name === 'Runa');
        const died = runa?.memories.findLast(({ code }) => code === 'died');
        expect(runa).toMatchObject({ alive: false, purse: 20, diedTick: died?.tick });
        // The cast came before anyone kept track, and newcomers still remember the day.
        expect(world.people.map(({ joinedTick }) => joinedTick !== null)).toEqual(
          world.people.map(({ memories }) => memories.some(({ code }) => code === 'arrived')),
        );
      });

      it('archives someone who died long before, and their coins reach the treasury', () => {
        const simulation = load();
        const { world } = simulation;
        simulation.resume();
        runTicks(simulation, 1);
        expect(world.people.some(({ id }) => id === 6)).toBe(false);
        expect(world.archive).toMatchObject([{ id: 6, name: 'Runa', estate: 20, lastJobId: null, joinedTick: null }]);
        expect(world.chronicle).toContainEqual({ tick: 9121, code: 'person_archived', personId: 6, contentId: null, value: 20 });
        const held =
          world.treasury + world.caravanReserve + coinsInEscrow(world) + coinsInProjects(world) +
          world.people.reduce((sum, { purse }) => sum + purse, 0);
        expect(held).toBe(world.moneyIssued);
        expect(() => simulation.exportSave()).not.toThrow();
      });
    }

    if (version === 7) {
      it('keeps the buildings, the one in progress, the archive, the party, and every coin', () => {
        const { world } = load();
        expect(world).toMatchObject({ archive: old.archive, chronicle: old.chronicle, expeditions: old.expeditions, treasury: 36 });
        expect(world.plots.flatMap(({ id, buildingId }) => (buildingId ? [[id, buildingId]] : []))).toEqual([
          [7, 'building.well'], [8, 'building.longhouse'], [9, 'building.cottage'], [12, 'building.watchtower'],
        ]);
        expect(world.projects).toMatchObject([{ plotId: 14, buildingId: 'building.cottage', coins: 30, workDone: 1 }]);
        expect(world.archive).toMatchObject([{ name: 'Runa' }]);
        const held =
          world.treasury + world.caravanReserve + coinsInEscrow(world) + coinsInProjects(world) +
          world.people.reduce((sum, { purse }) => sum + purse, 0);
        expect(held).toBe(world.moneyIssued);
      });

      it('plays a day exactly as the released version 7 code did', () => {
        const simulation = load();
        simulation.resume();
        runTicks(simulation, 2400);
        expect(hashState(withoutLevels(simulation))).toBe('f040c57782aa2ef1');
      });
    }

    if (version === 8) {
      it('keeps the buildings, the one in progress, the party, and every coin', () => {
        const { world } = load();
        expect(world).toMatchObject({ plots: old.plots, chronicle: old.chronicle, expeditions: old.expeditions, treasury: 28 });
        expect(world.plots.filter(({ buildingId }) => buildingId).length).toBe(5);
        expect(world.projects).toMatchObject([
          { plotId: 3, buildingId: 'building.watchtower', coins: 35, goods: { 'item.leather': 1 }, workDone: 52, kind: 'build' },
        ]);
        expect(heldCoins(world)).toBe(world.moneyIssued);
      });

      it('plays a day exactly as the released version 8 code did', () => {
        const simulation = load();
        simulation.resume();
        runTicks(simulation, 2400);
        expect(hashState(withoutWorks(simulation))).toBe('7851d23c5f9be66c');
      });

      it('can be fitted out and raised after loading, and every coin is still accounted for', () => {
        const simulation = load();
        const { world } = simulation;
        simulation.resume();
        // The tower that is in progress gives back what was not spent, which pays for the racks.
        world.stock['item.leather'] = 1;
        simulation.enqueue({ type: 'cancelBuild', plotId: 3 });
        simulation.enqueue({ type: 'updateMandate', personId: 5, mandateScope: 'crew', budgetCap: 40, riskTolerance: 1 });
        simulation.enqueue({ type: 'queueModule', plotId: 12, moduleId: 'module.training_dummies', personId: 5 });
        runTicks(simulation, 1);
        expect(simulation.commandLog.slice(2).map(({ rejected }) => rejected)).toEqual([undefined, undefined, undefined]);
        expect(world.projects).toMatchObject([{ plotId: 12, kind: 'module', overseerId: 5, coins: 20 }]);
        runTicks(simulation, 2400);
        expect(world.plots[11]).toMatchObject({ buildingId: 'building.guild_hall', moduleIds: ['module.training_dummies'] });
        expect(heldCoins(world)).toBe(world.moneyIssued);
        expect(new Simulation({ save: simulation.exportSave(), content: packed }).hash()).toBe(simulation.hash());
      });
    }

    if (version === 9) {
      it('keeps levels, modules, wear, the module on its way, the party, and every coin', () => {
        const { world } = load();
        expect(world).toMatchObject({ plots: old.plots, chronicle: old.chronicle, expeditions: old.expeditions, treasury: 16 });
        expect(world.plots.flatMap(({ id, buildingId, level, moduleIds, wear }) => (buildingId ? [[id, buildingId, level, moduleIds, wear]] : []))).toEqual([
          [8, 'building.longhouse', 1, [], 0],
          [9, 'building.dismantle_yard', 1, ['module.slag_chute'], 25],
          [11, 'building.tavern', 1, ['module.watch_lantern'], 25],
          [12, 'building.barracks', 2, ['module.training_dummies'], 25],
        ]);
        expect(world.projects).toEqual([
          { plotId: 12, kind: 'module', buildingId: 'building.barracks', moduleId: 'module.cell_bars', replacesId: null, overseerId: 5, coins: 30, goods: { 'item.iron_ingot': 2 }, workDone: 110, workTicks: 500 },
        ]);
        expect(heldCoins(world)).toBe(world.moneyIssued);
      });

      it('plays a day exactly as the released version 9 code did', () => {
        const simulation = load();
        simulation.resume();
        runTicks(simulation, 2400);
        expect(hashState(withoutSwaps(simulation))).toBe('bb35b848cd842422');
      });

      it('can swap and take out modules after loading, and every coin is still accounted for', () => {
        const simulation = load();
        const { world } = simulation;
        simulation.resume();
        const order = (command: Parameters<typeof simulation.enqueue>[0]): void => {
          // The captain is often away.
          while (world.expeditions.length > 0) {
            runTicks(simulation, 1);
          }
          simulation.enqueue(command);
          for (let tick = 0; tick < 4800 && (tick === 0 || world.projects.length > 0); tick++) {
            runTicks(simulation, 1);
            expect(heldCoins(world)).toBe(world.moneyIssued);
          }
          expect(simulation.commandLog.at(-1)?.rejected).toBeUndefined();
          expect(world.projects).toEqual([]);
        };
        (world.appointments as { loyalty: number }[]).forEach((entry) => (entry.loyalty = 100));
        order({ type: 'queueRemoval', plotId: 9, moduleId: 'module.slag_chute', personId: 2 });
        expect(world.plots[8]?.moduleIds).toEqual([]);
        expect(simulation.districtReports.findLast(({ type }) => type === 'removed')).toMatchObject({ plotId: 9, salvage: { 'item.iron_ingot': 1 } });
        world.stock['item.leather'] = 5;
        (world as { treasury: number }).treasury += 50;
        (world as { moneyIssued: number }).moneyIssued += 50;
        order({ type: 'queueSwap', plotId: 11, moduleId: 'module.brawl_pit', replacesId: 'module.watch_lantern', personId: 5 });
        expect(world.plots[10]?.moduleIds).toEqual(['module.brawl_pit']);
        expect(new Simulation({ save: simulation.exportSave(), content: packed }).hash()).toBe(simulation.hash());
      });
    }

    it('always migrates to the same world', () => {
      expect(load().hash()).toBe(migratedHash);
    });

    it('exports in the current version, which loads to the same world and text', () => {
      const exported = load().exportSave();
      expect(JSON.parse(exported).version).toBe(SAVE_VERSION);
      const again = new Simulation({ save: exported, content: packed });
      expect(again.hash()).toBe(migratedHash);
      expect(again.exportSave()).toBe(exported);
    });

    it('runs on: orders apply, and everyone finishes what they were doing and decides why', () => {
      const simulation = load();
      simulation.resume();
      runTicks(simulation, 1);
      const kept = old.people.filter((p: { ticksRemaining: number }) => p.ticksRemaining > 1);
      expect(kept.length).toBeGreaterThan(0);
      for (const { id, activityId, ticksRemaining } of kept) {
        expect(simulation.world.people.find((person) => person.id === id)).toMatchObject({
          activityId,
          ticksRemaining: ticksRemaining - 1,
        });
      }
      runTicks(simulation, 999);
      expect(simulation.commandLog).toHaveLength(2);
      expect(simulation.world.people.every(({ alive, reasons }) => !alive || reasons.length > 0)).toBe(true);
      const replayed = replay({ save, content: packed }, simulation.commandLog, old.tick + 1000);
      expect(replayed.hash()).toBe(simulation.hash());
    });

    it('is rejected before it is migrated if it is damaged', () => {
      const damaged = save.replace(`"tick":${old.tick}`, `"tick":${old.tick + 1}`);
      expect(rejection(damaged)).toBe('checksum-mismatch');
    });
  });

  it('a version 1 save with more people than the cast leaves the others nameless', () => {
    const crowded = rewrite(v1, ({ data }) => {
      data.world.people.push({ id: 11, activityId: null, ticksRemaining: 0 });
    });
    const { people } = new Simulation({ save: crowded, content: gameContent }).world;
    expect(people[10]).toMatchObject({ id: 11, name: null, traits: [], routineId: null });
  });
});

describe('content removed since the save', () => {
  const save = pausedWithCommands().exportSave();

  it('still loads, reports what was dropped, and gives people something new to do', () => {
    const smallerContent = {
      ...content,
      activities: content.activities.filter(({ id }) => id !== 'activity.toil'),
      items: [],
    };
    const before = new Simulation({ save, content });
    expect(before.repairs).toEqual([]);
    const toilers = before.world.people.filter((p) => p.activityId === 'activity.toil');
    expect(toilers.length).toBeGreaterThan(0);

    const loaded = new Simulation({ save, content: smallerContent });
    expect(loaded.repairs).toEqual([
      ...toilers.map(({ id }) => ({ type: 'activityRemoved', personId: id, activityId: 'activity.toil' })),
      { type: 'itemRemoved', itemId: 'item.turnip', quantity: 7 },
    ]);
    expect(loaded.world.stock).toEqual({});
    expect(loaded.world.treasury).toBe(before.world.treasury);

    loaded.resume();
    runTicks(loaded, 1);
    const known = smallerContent.activities.map(({ id }) => id as string);
    for (const { activityId } of loaded.world.people) {
      expect(known).toContain(activityId);
    }
  });

  it('closes the gap in the chain of office when a job is gone, and forgets traits, needs and routines', () => {
    const jobs = [
      { id: 'job.helper', label: 'Helper', activityScores: {}, readiness: 0, craftTier: 0, dailyWage: 3, appoints: null, training: {} },
    ] as const;
    const loaded = new Simulation({ save, content: { ...content, jobs, needs: [], traits: [], routines: [] } });
    expect(new Set(loaded.repairs.map(({ type }) => type))).toEqual(
      new Set(['needRemoved', 'traitRemoved', 'routineRemoved', 'jobRemoved']),
    );
    expect(loaded.repairs).toContainEqual({ type: 'jobRemoved', personId: 1, jobId: 'job.chief' });
    expect(loaded.world.appointments).toMatchObject([
      { personId: 2, appointedById: null, appointmentDepth: 0 },
      { personId: 3, appointedById: 2, appointmentDepth: 1 },
    ]);
    const [ann, ben] = loaded.world.people;
    expect(ann?.memories.at(-1)).toEqual({ tick: 300, code: 'role_ended', personId: null });
    expect(ben?.memories.at(-1)).toEqual({ tick: 300, code: 'patron_lost', personId: 1 });
    for (const person of loaded.world.people) {
      expect(person).toMatchObject({ needs: {}, traits: [], routineId: null });
      expect(person.reasons.every(({ contentId }) => contentId === null || contentId === 'job.helper')).toBe(true);
    }
    loaded.resume();
    runTicks(loaded, 50);
    expect(() => loaded.exportSave()).not.toThrow();
  });
});
