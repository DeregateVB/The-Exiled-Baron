import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canonicalize, hashState } from '../src/hash.ts';
import { replay, SAVE_VERSION, SaveError, Simulation } from '../src/index.ts';
import { fixtureContent, options, runTicks } from './fixture.ts';

const content = fixtureContent;
const person = { id: 1, activityId: null, ticksRemaining: 0 };
const richOptions = { ...options, treasury: 120, stock: { 'item.turnip': 7 } };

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
  data: { world: Record<string, unknown>; pendingCommands: unknown[] };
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
    expect(loaded.commandLog.map(({ tick, command }) => [tick, command.value])).toEqual([
      [300, 20],
      [300, 95],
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
    ['a changed value', save.replace('"treasury":120', '"treasury":121')],
    ['a dropped command', save.replace('{"type":"setWorkPriority","value":20},', '')],
    ['a fractional number', save.replace('"treasury":120', '"treasury":1.5')],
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
    ['a broken random stream', ({ data }) => (data.world.rng = { activity: [1, 2, 3] })],
    ['a duplicate person ID', ({ data }) => (data.world.people = [person, person])],
    ['an unknown command', ({ data }) => (data.pendingCommands = [{ type: 'smite', value: 1 }])],
    ['an out-of-range command', ({ data }) => (data.pendingCommands = [{ type: 'setWorkPriority', value: 101 }])],
  ])('%s is invalid even with a matching checksum', (_, change) => {
    expect(rejection(rewrite(save, change))).toBe('invalid-data');
  });
});

describe('old saves', () => {
  // Both files were written by running the merged Batch 1 code (commit d3c51f5).
  const v0 = readFixture('save-v0.json');

  it('a version 0 save migrates with no money or stock', () => {
    const { world } = new Simulation({ save: v0, content });
    const saved = JSON.parse(v0);
    expect(saved.version).toBe(0);
    expect(world).toEqual({ ...saved.data.world, treasury: 0, moneyIssued: 0, stock: {} });
  });

  it('a version 0 save continues exactly as Batch 1 would have', () => {
    const simulation = new Simulation({ save: v0, content });
    simulation.resume();
    runTicks(simulation, 500);
    const { treasury, moneyIssued, stock, ...batch1State } = simulation.world;
    expect({ treasury, moneyIssued, stock }).toEqual({ treasury: 0, moneyIssued: 0, stock: {} });
    expect(batch1State).toEqual(JSON.parse(readFixture('save-v0-after-500-ticks.json')));
  });

  it('exports again in the current version', () => {
    const save = new Simulation({ save: v0, content }).exportSave();
    expect(JSON.parse(save).version).toBe(SAVE_VERSION);
    expect(rejection(save)).toBe('accepted');
  });

  it('a damaged version 0 save is rejected before it is migrated', () => {
    expect(rejection(v0.replace('"tick":500', '"tick":501'))).toBe('checksum-mismatch');
  });
});

describe('content removed since the save', () => {
  const save = pausedWithCommands().exportSave();
  const smallerContent = {
    activities: content.activities.filter(({ id }) => id !== 'activity.toil'),
    items: [],
  };

  it('still loads, reports what was dropped, and gives people something new to do', () => {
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
    expect(loaded.world.treasury).toBe(120);

    loaded.resume();
    runTicks(loaded, 1);
    const known = smallerContent.activities.map(({ id }) => id);
    for (const { activityId } of loaded.world.people) {
      expect(known).toContain(activityId);
    }
  });
});
