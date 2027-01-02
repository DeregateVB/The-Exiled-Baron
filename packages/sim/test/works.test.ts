import { readdirSync, readFileSync } from 'node:fs';
import {
  type BuildingDef,
  content as gameContent,
  type ContentPack,
  type ModuleDef,
  type ModuleId,
  type PerLevel,
  type PlaceEffect,
  WEAR_MAX as CONTENT_WEAR_MAX,
  WORN as CONTENT_WORN,
} from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { weighBounty } from '../src/bounty-reasons.ts';
import { placeEffects } from '../src/building-effects.ts';
import { coinsInEscrow, coinsInProjects, type Command, CommandError, replay, Simulation, WEAR_MAX, type WorldState, WORN } from '../src/index.ts';
import { endAppointment } from '../src/office.ts';
import { arrangeContent } from '../src/sim-content.ts';
import { finishTalk } from '../src/talk.ts';
import { isWorksOrder } from '../src/works.ts';
import { districtContent, guildContent, marketContent, runTicks } from './fixture.ts';

const NO_HEAT = { landValue: 0, noise: 0, hazard: 0 };
const everyLevel = (effects: readonly PlaceEffect[]): PerLevel<readonly PlaceEffect[]> => [effects, effects, effects, effects, effects];
const step = (minSkill: number) => ({ minSkill, coinCost: 20, stockCost: [{ itemId: 'item.turnip', quantity: 2 }], workTicks: 40 }) as const;

/** A hut that can be raised, and the modules that fit into it. */
const hut: BuildingDef = {
  ...(districtContent.buildings[0] as BuildingDef),
  levelTable: { beds: [4, 5, 6, 7, 8], moduleSlots: [1, 2, 2, 2, 2], upkeep: [3, 5, 7, 9, 11], heat: [NO_HEAT, NO_HEAT, NO_HEAT, NO_HEAT, NO_HEAT] },
  upgrade: {
    jobIds: ['job.chief'],
    skillId: 'skill.lead',
    appeal: { 'trait.warm': -100 },
    steps: [step(10), step(30), step(40), step(50)],
  },
};
const makeModule = (id: ModuleId, effects: readonly PlaceEffect[], change: Partial<ModuleDef> = {}): ModuleDef => ({
  id,
  label: id,
  attachesTo: ['building.hut'],
  installedBy: ['job.chief', 'job.helper'],
  otherInstallers: [],
  status: 'active',
  effect: 'Words.',
  tradeOff: 'Words.',
  notes: 'Words.',
  play: {
    skillId: 'skill.lead',
    minSkill: 5,
    appeal: {},
    coinCost: 10,
    stockCost: [],
    workTicks: 20,
    upkeep: 2,
    heat: { landValue: 0, noise: 7, hazard: 0 },
    effects,
    about: 'Words.',
  },
  ...change,
});

/** Nobody earns, spends or builds anything by themselves. */
const pack: ContentPack = {
  ...districtContent,
  activities: districtContent.activities.filter(({ effect }) => effect === null),
  jobs: districtContent.jobs.map((job) => ({ ...job, dailyWage: 0 })),
  skills: [{ id: 'skill.lead', label: 'Lead' }],
  buildings: [hut, ...districtContent.buildings.slice(1)],
  modules: [
    makeModule('module.oven', [{ id: 'vigilance', points: 2 }]),
    makeModule('module.bell', [{ id: 'quarrel_chance', percent: 5 }]),
    makeModule('module.anvil', [], { attachesTo: ['building.kiln'] }),
    makeModule('module.dream', [], { status: 'planned', play: null }),
  ],
  cast: districtContent.cast.map((member) => ({
    ...member,
    skills: { 'skill.lead': member.name === 'Ann' ? 20 : 4 },
    role: member.role && { ...member.role, budgetCap: 100 },
  })),
};
const withBuilders: ContentPack = { ...pack, activities: districtContent.activities.filter(({ effect }) => effect?.id !== 'mint_coins') };

const start = (content: ContentPack = pack, treasury = 100): Simulation =>
  new Simulation({ seed: 5, population: 4, content, treasury, stock: { 'item.turnip': 10 } });
const coinsHeld = ({ world }: Simulation): number =>
  world.treasury + world.caravanReserve + coinsInProjects(world) + coinsInEscrow(world) +
  world.people.reduce((sum, { purse }) => sum + purse, 0);
const raise = (personId = 1, plotId = 2): Command => ({ type: 'queueUpgrade', plotId, personId });
const install = (moduleId: ModuleId, personId = 1, plotId = 2): Command => ({ type: 'queueModule', plotId, moduleId, personId });
const swap = (moduleId: ModuleId, replacesId: ModuleId, personId = 1, plotId = 2): Command => ({ type: 'queueSwap', plotId, moduleId, replacesId, personId });
const remove = (moduleId: ModuleId, personId = 1, plotId = 2): Command => ({ type: 'queueRemoval', plotId, moduleId, personId });
const give = (simulation: Simulation, ...commands: Command[]): unknown[] => {
  const before = simulation.commandLog.length;
  commands.forEach((command) => {
    simulation.enqueue(command);
  });
  runTicks(simulation, 1);
  return simulation.commandLog.slice(before).map(({ rejected }) => rejected ?? null);
};
const worldOf = (simulation: Simulation): WorldState => simulation.world as WorldState;
const plotOf = (simulation: Simulation) => worldOf(simulation).plots[1] as WorldState['plots'][number];

describe('orders for works', () => {
  it('hold the costs and count against the budget of the person in charge', () => {
    const simulation = start();
    expect(give(simulation, raise())).toEqual([null]);
    expect(simulation.world.projects).toEqual([
      { plotId: 2, kind: 'upgrade', buildingId: 'building.hut', moduleId: null, replacesId: null, overseerId: 1, coins: 20, goods: { 'item.turnip': 2 }, workDone: 0, workTicks: 40 },
    ]);
    expect(simulation.world).toMatchObject({ treasury: 80, moneyIssued: 100, stock: { 'item.turnip': 8 } });
    expect(simulation.world.appointments[0]).toMatchObject({ personId: 1, budgetSpent: 20 });
    expect(coinsHeld(simulation)).toBe(100);
  });

  it('are carried out by builders, and then the coins are spent', () => {
    const simulation = start(withBuilders);
    give(simulation, raise());
    runTicks(simulation, 30);
    expect(plotOf(simulation)).toMatchObject({ level: 2, moduleIds: [] });
    expect(simulation.villageStats().beds).toBe(5);
    expect(give(simulation, install('module.oven'))).toEqual([null]);
    runTicks(simulation, 20);
    expect(give(simulation, install('module.bell'))).toEqual([null]);
    runTicks(simulation, 20);
    expect(plotOf(simulation)).toMatchObject({ level: 2, moduleIds: ['module.bell', 'module.oven'] });
    expect(simulation.world).toMatchObject({ treasury: 60, moneyIssued: 60, projects: [] });
    expect(simulation.districtReports.map(({ type }) => type)).toEqual(['upgraded', 'installed', 'installed']);
    expect(simulation.world.chronicle).toMatchObject([
      { code: 'building_upgraded', contentId: 'building.hut', value: 2 },
      { code: 'module_installed', contentId: 'module.oven', value: 2 },
      { code: 'module_installed', contentId: 'module.bell', value: 2 },
    ]);
    // Each module adds to the heat of its building.
    expect(simulation.plotHeat()[1]?.noise).toBe((start(withBuilders).plotHeat()[1]?.noise ?? 0) + 14);
  });

  it.each<[string, (simulation: Simulation) => void, Command, string]>([
    ['an empty plot', () => undefined, raise(1, 5), 'no_building'],
    ['a plot with works', (s) => give(s, raise()), install('module.oven'), 'works_underway'],
    ['a building without higher levels', (s) => Object.assign(plotOf(s), { zoneId: 'zone.craft', buildingId: 'building.kiln' }), raise(), 'not_upgradable'],
    ['the highest level', (s) => (plotOf(s).level = 5), raise(), 'max_level'],
    ['a module for other buildings', () => undefined, install('module.anvil'), 'module_mismatch'],
    ['a module that is there', (s) => (plotOf(s).moduleIds = ['module.oven']), install('module.oven'), 'already_installed'],
    ['a building without a free slot', (s) => (plotOf(s).moduleIds = ['module.oven']), install('module.bell'), 'no_free_slot'],
    ['a removal of what is not there', () => undefined, remove('module.oven'), 'not_installed'],
    ['a swap for what is not there', (s) => (plotOf(s).moduleIds = ['module.oven']), swap('module.bell', 'module.bell'), 'not_installed'],
    ['a swap with itself', (s) => (plotOf(s).moduleIds = ['module.oven']), swap('module.oven', 'module.oven'), 'already_installed'],
    ['a swap for a module of other buildings', (s) => (plotOf(s).moduleIds = ['module.oven']), swap('module.anvil', 'module.oven'), 'module_mismatch'],
    ['a removal while there are works', (s) => { plotOf(s).moduleIds = ['module.oven']; give(s, raise()); }, remove('module.oven'), 'works_underway'],
    ['a swap under someone who knows too little', (s) => (plotOf(s).moduleIds = ['module.oven']), swap('module.bell', 'module.oven', 2), 'rank_too_low'],
    ['a swap beyond the budget', (s) => { plotOf(s).moduleIds = ['module.oven']; (worldOf(s).appointments[0] as { budgetCap: number }).budgetCap = 9; }, swap('module.bell', 'module.oven'), 'over_budget_cap'],
    ['a removal under someone disloyal', (s) => { plotOf(s).moduleIds = ['module.oven']; (worldOf(s).appointments[0] as { loyalty: number }).loyalty = 39; }, remove('module.oven'), 'staff_refused'],
    ['a removal on an empty plot', () => undefined, remove('module.oven', 1, 5), 'no_building'],
    ['someone without a job', () => undefined, raise(4), 'no_office'],
    ['someone with another job', () => undefined, raise(2), 'wrong_job'],
    ['someone who knows too little', () => undefined, install('module.oven', 2), 'rank_too_low'],
    ['a level beyond their skill', (s) => (plotOf(s).level = 2), raise(), 'rank_too_low'],
    ['someone disloyal', (s) => (worldOf(s).appointments[0] as { loyalty: number }).loyalty = 39, raise(), 'staff_refused'],
    ['someone who dislikes the idea', (s) => (worldOf(s).people[0] as { traits: string[] }).traits = ['trait.warm'], raise(), 'staff_refused'],
    ['a small budget', (s) => (worldOf(s).appointments[0] as { budgetCap: number }).budgetCap = 19, raise(), 'over_budget_cap'],
    ['a budget that is spent', (s) => (worldOf(s).appointments[0] as { budgetSpent: number }).budgetSpent = 81, raise(), 'over_budget_cap'],
    ['an empty treasury', (s) => Object.assign(worldOf(s), { treasury: 19, moneyIssued: 19 }), raise(), 'insufficient_treasury'],
    ['missing goods', (s) => (worldOf(s).stock['item.turnip'] = 1), raise(), 'insufficient_stock'],
  ])('are refused for %s, and then change nothing', (_, change, command, code) => {
    const simulation = start();
    change(simulation);
    const before = structuredClone({ ...simulation.world, tick: 0, people: [], rng: null });
    const check = isWorksOrder(command) ? simulation.checkWorks(command) : null;
    expect(check?.blockedBy).toBe(code);
    expect(give(simulation, command)).toEqual([code]);
    const { plots, projects, treasury, moneyIssued, stock, appointments } = simulation.world;
    expect({ plots, projects, treasury, moneyIssued, stock, appointments }).toEqual({
      plots: before.plots, projects: before.projects, treasury: before.treasury,
      moneyIssued: before.moneyIssued, stock: before.stock, appointments: before.appointments,
    });
  });

  it('say what someone thinks who refuses, and chance has no part in it', () => {
    const simulation = start();
    (worldOf(simulation).people[0] as { traits: string[] }).traits = ['trait.warm'];
    (worldOf(simulation).appointments[0] as { loyalty: number }).loyalty = 60;
    const rng = structuredClone(simulation.world.rng);
    const check = simulation.checkWorks({ type: 'queueUpgrade', plotId: 2, personId: 1 });
    expect(check).toMatchObject({ blockedBy: 'staff_refused', plan: { coinCost: 20, minSkill: 10 } });
    expect(check.reasons).toEqual([
      { code: 'trait', contentId: 'trait.warm', personId: null, points: -100 },
      { code: 'allegiance', contentId: null, personId: null, points: 40 },
    ]);
    expect(simulation.world.rng).toEqual(rng);
  });

  it.each<[Command, string]>([
    [raise(1, 99), 'unknown_plot'],
    [raise(99), 'unknown_person'],
    [install('module.gone'), 'unknown_module'],
    [install('module.dream'), 'unknown_module'],
    [remove('module.gone'), 'unknown_module'],
    [swap('module.oven', 'module.dream'), 'unknown_module'],
    [swap('module.gone', 'module.oven'), 'unknown_module'],
    [remove('module.oven', 1, 99), 'unknown_plot'],
    [swap('module.oven', 'module.bell', 99), 'unknown_person'],
  ])('%o is refused at once', (command, code) => {
    let caught: unknown;
    try {
      start().enqueue(command);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(CommandError);
    expect((caught as CommandError).code).toBe(code);
  });
});

describe('works without anyone in charge', () => {
  /** 20 coins and 2 turnips, of which this share is not spent yet. */
  const underway = (workDone: number): Simulation => {
    const simulation = start();
    give(simulation, raise());
    Object.assign(worldOf(simulation).projects[0] ?? {}, { workDone });
    return simulation;
  };
  const cases: [number, number, number][] = [[0, 20, 2], [1, 19, 1], [10, 15, 1], [39, 0, 0]];

  it.each(cases)('after %i of 40 ticks, a dismissal gives back %i coins and %i goods', (workDone, coins, goods) => {
    const simulation = underway(workDone);
    expect(give(simulation, { type: 'dismiss', personId: 1 })).toEqual([null]);
    expect(simulation.world).toMatchObject({
      projects: [], treasury: 80 + coins, moneyIssued: 80 + coins, stock: { 'item.turnip': 8 + goods },
    });
    expect(coinsHeld(simulation)).toBe(simulation.world.moneyIssued);
    expect(plotOf(simulation).level).toBe(1);
    expect(simulation.districtReports).toEqual([{ type: 'worksStopped', tick: 1, plotId: 2, buildingId: 'building.hut', personId: 1 }]);
    expect(simulation.world.chronicle).toEqual([{ tick: 1, code: 'works_stopped', personId: 1, contentId: 'building.hut', value: 2 }]);
  });

  it.each(cases)('after %i of 40 ticks, a death gives back %i coins and %i goods', (workDone, coins, goods) => {
    const simulation = underway(workDone);
    endAppointment(worldOf(simulation), 1, 'died');
    expect(simulation.world).toMatchObject({ projects: [], treasury: 80 + coins, stock: { 'item.turnip': 8 + goods } });
    expect(coinsHeld(simulation)).toBe(simulation.world.moneyIssued);
  });

  it('stop too when someone dies on an expedition', () => {
    const deadly: ContentPack = {
      ...pack,
      activities: [...pack.activities, ...guildContent.activities.slice(-2)],
      traits: [...pack.traits, ...guildContent.traits.slice(-1)],
      items: guildContent.items,
      dungeons: guildContent.dungeons.map((dungeon) => ({ ...dungeon, dangerRating: 400, travelTicks: 2, minDelveTicks: 2, maxDelveTicks: 2 })),
      cast: pack.cast.map((member) => (member.name === 'Ann' ? { ...member, traits: ['trait.bold'] } : member)),
    };
    let deaths = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const simulation = new Simulation({ seed, population: 8, content: deadly, treasury: 100, stock: { 'item.turnip': 10 } });
      give(simulation, raise(), { type: 'postBounty', dungeonId: 'dungeon.pit', reward: 9, minPartySize: 1 });
      runTicks(simulation, 40);
      expect(coinsHeld(simulation)).toBe(simulation.world.moneyIssued);
      if (simulation.world.people[0]?.alive === false) {
        deaths += 1;
        expect(simulation.world.projects).toEqual([]);
        expect(simulation.districtReports).toMatchObject([{ type: 'worksStopped', personId: 1 }]);
        expect(() => simulation.exportSave()).not.toThrow();
      }
    }
    expect(deaths).toBeGreaterThan(0);
  });

  it('go on when somebody else loses their job', () => {
    const simulation = underway(10);
    give(simulation, { type: 'dismiss', personId: 2 });
    expect(simulation.world.projects).toMatchObject([{ overseerId: 1, workDone: 10 }]);
  });

  it('give back what is not spent when the player cancels them', () => {
    const simulation = underway(10);
    expect(give(simulation, { type: 'cancelBuild', plotId: 2 })).toEqual([null]);
    expect(simulation.world).toMatchObject({ treasury: 95, moneyIssued: 95, projects: [] });
    expect(simulation.world.plots[1]?.buildingId).toBe('building.hut');
  });

  it('stop when content has lost the job, and the rest comes back', () => {
    const save = underway(10).exportSave();
    const loaded = new Simulation({ save, content: { ...pack, jobs: pack.jobs.filter(({ id }) => id !== 'job.chief') } });
    expect(loaded.repairs).toEqual([{ type: 'jobRemoved', personId: 1, jobId: 'job.chief' }]);
    expect(loaded.world).toMatchObject({ projects: [], treasury: 95, moneyIssued: 95 });
    expect(coinsHeld(loaded)).toBe(95);
  });

  it('give everything back when content has lost the module or the building', () => {
    const simulation = start();
    give(simulation, install('module.oven'));
    Object.assign(worldOf(simulation).projects[0] ?? {}, { workDone: 15 });
    const save = simulation.exportSave();
    const noModule = new Simulation({ save, content: { ...pack, modules: [] } });
    expect(noModule.repairs).toEqual([{ type: 'moduleRemoved', plotId: 2, moduleId: 'module.oven' }]);
    const noBuilding = new Simulation({ save, content: { ...pack, buildings: pack.buildings.slice(1) } });
    expect(noBuilding.repairs).toEqual([{ type: 'buildingRemoved', buildingId: 'building.hut' }]);
    for (const loaded of [noModule, noBuilding]) {
      expect(loaded.world).toMatchObject({ projects: [], treasury: 100, moneyIssued: 100 });
      expect(coinsHeld(loaded)).toBe(100);
      expect(() => loaded.exportSave()).not.toThrow();
    }
  });
});

describe('taking modules out and replacing them', () => {
  const priced: ContentPack = {
    ...withBuilders,
    modules: pack.modules.map((entry) => ({
      ...entry,
      play: entry.play && { ...entry.play, stockCost: [{ itemId: 'item.turnip', quantity: 3 }], appeal: { 'trait.warm': -100 } },
    })),
  };
  const idle: ContentPack = { ...priced, activities: pack.activities };
  const fitted = (content: ContentPack): Simulation => {
    const simulation = start(content);
    plotOf(simulation).moduleIds = ['module.oven'];
    return simulation;
  };

  it('a removal costs only work, a third of it, and gives back half the goods, both rounded up', () => {
    const simulation = fitted(priced);
    expect(give(simulation, remove('module.oven', 2))).toEqual([null]);
    expect(simulation.world.projects).toMatchObject([{ kind: 'remove', moduleId: 'module.oven', replacesId: null, overseerId: 2, coins: 0, goods: {}, workTicks: 7 }]);
    expect(plotOf(simulation).moduleIds).toEqual(['module.oven']);
    expect(simulation.world.appointments[1]?.budgetSpent).toBe(0);
    runTicks(simulation, 20);
    expect(plotOf(simulation).moduleIds).toEqual([]);
    expect(simulation.world).toMatchObject({ treasury: 100, moneyIssued: 100, stock: { 'item.turnip': 12 }, projects: [] });
    expect(simulation.districtReports).toMatchObject([{ type: 'removed', plotId: 2, moduleId: 'module.oven', salvage: { 'item.turnip': 2 } }]);
    expect(simulation.world.chronicle).toMatchObject([{ code: 'module_removed', contentId: 'module.oven', value: 2 }]);
  });

  it('a swap needs no free slot, costs the new module, and exchanges them in one step', () => {
    const simulation = fitted(priced);
    expect(give(simulation, swap('module.bell', 'module.oven'))).toEqual([null]);
    expect(simulation.world).toMatchObject({ treasury: 90, stock: { 'item.turnip': 7 } });
    while (simulation.world.projects.length > 0) {
      expect(plotOf(simulation).moduleIds).toEqual(['module.oven']);
      expect(coinsHeld(simulation)).toBe(simulation.world.moneyIssued);
      expect(() => simulation.exportSave()).not.toThrow();
      runTicks(simulation, 1);
    }
    expect(plotOf(simulation).moduleIds).toEqual(['module.bell']);
    expect(simulation.world).toMatchObject({ treasury: 90, moneyIssued: 90, stock: { 'item.turnip': 9 } });
    expect(simulation.districtReports).toMatchObject([{ type: 'installed', moduleId: 'module.bell', replacedId: 'module.oven', salvage: { 'item.turnip': 2 } }]);
    expect(simulation.world.chronicle).toMatchObject([
      { code: 'module_removed', contentId: 'module.oven' },
      { code: 'module_installed', contentId: 'module.bell' },
    ]);
  });

  it.each<[string, Command, number, number]>([
    // 10 coins and 3 goods for 20 ticks of work, of which 5 are done.
    ['a swap', swap('module.bell', 'module.oven'), 97, 9],
    ['a removal', remove('module.oven'), 100, 10],
  ])('%s that is cancelled, or loses who is in charge, leaves the old module and returns what was not spent', (_, order, treasury, turnips) => {
    for (const end of [{ type: 'cancelBuild', plotId: 2 }, { type: 'dismiss', personId: 1 }] as const) {
      const simulation = fitted(idle);
      give(simulation, order);
      Object.assign(worldOf(simulation).projects[0] ?? {}, { workDone: 5 });
      expect(give(simulation, end)).toEqual([null]);
      expect(plotOf(simulation).moduleIds).toEqual(['module.oven']);
      expect(simulation.world).toMatchObject({ treasury, moneyIssued: treasury, stock: { 'item.turnip': turnips }, projects: [] });
      expect(coinsHeld(simulation)).toBe(simulation.world.moneyIssued);
    }
  });

  it('only loyalty counts for a removal, but a new module has to please', () => {
    const simulation = fitted(idle);
    (worldOf(simulation).people[0] as { traits: string[] }).traits = ['trait.warm'];
    expect(simulation.checkWorks({ type: 'queueRemoval', plotId: 2, moduleId: 'module.oven', personId: 1 })).toMatchObject({ blockedBy: null });
    expect(simulation.checkWorks({ type: 'queueSwap', plotId: 2, moduleId: 'module.bell', replacesId: 'module.oven', personId: 1 })).toMatchObject({ blockedBy: 'staff_refused' });
  });

  it('gains nothing: putting a module in and taking it out again loses coins and goods', () => {
    const simulation = start(priced);
    give(simulation, install('module.oven'));
    runTicks(simulation, 30);
    give(simulation, remove('module.oven'));
    runTicks(simulation, 30);
    expect(simulation.world).toMatchObject({ treasury: 90, moneyIssued: 90, stock: { 'item.turnip': 9 } });
  });

  it('are offered next to what is there, with what comes back', () => {
    const simulation = fitted(idle);
    expect(simulation.worksOptions(plotOf(simulation)).map(({ kind, moduleId, replacesId, blockedBy, workTicks }) => [kind, moduleId, replacesId, blockedBy, workTicks])).toEqual([
      ['upgrade', null, null, null, 40],
      ['module', 'module.bell', null, 'no_free_slot', 0],
      ['module', 'module.bell', 'module.oven', null, 20],
      ['remove', 'module.oven', null, null, 7],
    ]);
    expect(simulation.worksOptions(plotOf(simulation)).map(({ salvage }) => salvage['item.turnip'])).toEqual([undefined, undefined, 2, 2]);
  });

  it('go back in full when content has lost either module', () => {
    for (const lost of ['module.oven', 'module.bell']) {
      const simulation = fitted(idle);
      give(simulation, swap('module.bell', 'module.oven'));
      Object.assign(worldOf(simulation).projects[0] ?? {}, { workDone: 5 });
      const loaded = new Simulation({ save: simulation.exportSave(), content: { ...idle, modules: idle.modules.filter(({ id }) => id !== lost) } });
      expect(loaded.repairs).toEqual([{ type: 'moduleRemoved', plotId: 2, moduleId: lost }]);
      expect(loaded.world).toMatchObject({ projects: [], treasury: 100, moneyIssued: 100, stock: { 'item.turnip': 10 } });
      expect(loaded.world.plots[1]?.moduleIds).toEqual(lost === 'module.oven' ? [] : ['module.oven']);
      expect(() => loaded.exportSave()).not.toThrow();
    }
    const simulation = fitted(idle);
    give(simulation, remove('module.oven'));
    const loaded = new Simulation({ save: simulation.exportSave(), content: { ...idle, modules: [] } });
    expect(loaded.repairs).toEqual([{ type: 'moduleRemoved', plotId: 2, moduleId: 'module.oven' }]);
    expect(loaded.world.projects).toEqual([]);
  });

  it('continue from a save in the middle, and replay to the same hash', () => {
    const source = { seed: 5, population: 4, content: priced, treasury: 100, stock: { 'item.turnip': 10 } };
    const original = new Simulation(source);
    give(original, install('module.oven'));
    runTicks(original, 30);
    give(original, swap('module.bell', 'module.oven'));
    original.pause();
    original.enqueue(raise());
    original.enqueue(remove('module.bell'));
    const loaded = new Simulation({ save: original.exportSave(), content: priced });
    for (const simulation of [original, loaded]) {
      simulation.resume();
      runTicks(simulation, 60);
      give(simulation, remove('module.bell'));
      runTicks(simulation, 60);
      expect(plotOf(simulation).moduleIds).toEqual([]);
    }
    expect(loaded.hash()).toBe(original.hash());
    expect(replay(source, original.commandLog, original.world.tick).hash()).toBe(original.hash());
  });
});

describe('upkeep and wear', () => {
  it('costs coins every day, which leave the world, and modules cost more', () => {
    const simulation = start();
    plotOf(simulation).moduleIds = ['module.oven'];
    expect(simulation.plotUpkeep()).toEqual([0, 5, 0, 0, 0, 0]);
    runTicks(simulation, 100);
    expect(simulation.world.treasury).toBe(100);
    runTicks(simulation, 1);
    expect(simulation.world).toMatchObject({ treasury: 95, moneyIssued: 95 });
    expect(coinsHeld(simulation)).toBe(95);
  });

  it('wears a building out when it is not paid, until it is a ruin, and repairs it slowly afterwards', () => {
    const simulation = start(pack, 2);
    plotOf(simulation).level = 3;
    const days: [number, number][] = [];
    for (let day = 1; day <= 5; day++) {
      runTicks(simulation, day === 1 ? 101 : 100);
      days.push([plotOf(simulation).wear, simulation.villageStats().beds]);
    }
    // Level 3 has 6 beds, level 2 has 5, and a ruin has none.
    expect(days).toEqual([[25, 6], [50, 5], [75, 5], [100, 0], [100, 0]]);
    expect([WORN, WEAR_MAX]).toEqual([CONTENT_WORN, CONTENT_WEAR_MAX]);
    expect(simulation.world).toMatchObject({ treasury: 2, moneyIssued: 2 });
    expect(simulation.world.chronicle).toEqual([{ tick: 400, code: 'building_ruined', personId: null, contentId: 'building.hut', value: 2 }]);
    expect(simulation.districtReports).toHaveLength(5);
    expect(simulation.districtReports[0]).toEqual({ type: 'unpaid', tick: 100, plotId: 2, buildingId: 'building.hut', wear: 25 });
    Object.assign(worldOf(simulation), { treasury: 50, moneyIssued: 50 });
    runTicks(simulation, 100);
    expect(plotOf(simulation).wear).toBe(90);
    expect(simulation.villageStats().beds).toBe(5);
    expect(simulation.world.treasury).toBe(43);
  });
});

describe('what buildings and modules do', () => {
  const arranged = (effects: readonly PlaceEffect[], base: ContentPack = pack): ContentPack => ({
    ...base,
    buildings: [{ ...hut, effects: everyLevel(effects) }, ...base.buildings.filter(({ id }) => id !== 'building.hut')],
  });

  it('comes from one resolver: the best of each kind, one level lower if worn, nothing while there are works', () => {
    const leveled: ContentPack = {
      ...pack,
      buildings: [{ ...hut, effects: [1, 2, 3, 4, 5].map((points) => [{ id: 'vigilance', points }]) as unknown as BuildingDef['effects'] }],
    };
    const simulation = start(leveled);
    const points = (): number[] =>
      placeEffects(worldOf(simulation), arrangeContent(leveled)).map(({ effect }) => (effect.id === 'vigilance' ? effect.points : 0));
    expect(points()).toEqual([1]);
    Object.assign(worldOf(simulation).plots[4] ?? {}, { zoneId: 'zone.home', buildingId: 'building.hut', level: 3, moduleIds: ['module.oven'] });
    plotOf(simulation).moduleIds = ['module.oven'];
    // Level 3, not 1 and 3, and one oven.
    expect(points()).toEqual([3, 2]);
    Object.assign(worldOf(simulation).plots[4] ?? {}, { wear: WORN });
    expect(points()).toEqual([2, 2]);
    Object.assign(worldOf(simulation).plots[4] ?? {}, { wear: WEAR_MAX });
    plotOf(simulation).moduleIds = [];
    expect(points()).toEqual([1]);
    give(simulation, raise());
    expect(points()).toEqual([]);
  });

  it('activity_scores: counts as a reason of its own', () => {
    const simulation = start(arranged([{ id: 'activity_scores', scores: { 'activity.wander': 900 } }]));
    runTicks(simulation, 1);
    for (const { activityId, reasons } of simulation.world.people) {
      expect(activityId).toBe('activity.wander');
      expect(reasons[0]).toEqual({ code: 'place', contentId: 'building.hut', personId: null, points: 900 });
    }
    expect(new Simulation({ save: simulation.exportSave(), content: pack }).repairs).toEqual([]);
    const gone = new Simulation({ save: simulation.exportSave(), content: { ...pack, buildings: [] } });
    expect(gone.world.people.every(({ reasons }) => reasons.every(({ code }) => code !== 'place'))).toBe(true);
  });

  it('extra_relief: a need falls faster during one activity', () => {
    const relief = (effects: readonly PlaceEffect[]): number => {
      const simulation = start(arranged(effects));
      const [person] = worldOf(simulation).people;
      Object.assign(person ?? {}, { activityId: 'activity.rest', ticksRemaining: 50, needs: { 'need.sleep': 5000, 'need.talk': 5000 } });
      runTicks(simulation, 1);
      return 5000 - (person?.needs['need.sleep'] ?? 0);
    };
    expect(relief([])).toBe(700);
    expect(relief([{ id: 'extra_relief', activityId: 'activity.rest', needId: 'need.sleep', points: 50 }])).toBe(750);
    expect(relief([{ id: 'extra_relief', activityId: 'activity.gossip', needId: 'need.talk', points: 50 }])).toBe(700);
  });

  it('vigilance: thieves take less, or more, but always something', () => {
    const lost = (points: number): number => {
      const simulation = start({
        ...arranged([{ id: 'vigilance', points }]),
        events: [{ id: 'event.theft', label: 'Theft', chance: 100, chancePerHazard: 0, minTierId: null, effect: { id: 'lose_stock', itemIds: ['item.turnip'], maxQuantity: 1 } }],
      });
      runTicks(simulation, 51);
      return 10 - (simulation.world.stock['item.turnip'] ?? 0);
    };
    expect([lost(0), lost(5), lost(-2)]).toEqual([1, 1, 3]);
  });

  it('quarrel_chance and settle_quarrels: more quarrels, less harm, and now and then an injury', () => {
    const settle = { id: 'settle_quarrels', feelingPercent: 50, injuryPercent: 100, injuredTicks: 600 } as const;
    const talk = (effects: readonly PlaceEffect[]) => {
      const content = arranged(effects);
      const simulation = start({ ...content, traits: content.traits.map((trait) => ({ ...trait, warmth: 0 })) });
      const world = worldOf(simulation);
      const [, , cat, dan] = world.people;
      if (!cat || !dan) {
        throw new Error('The cast is incomplete');
      }
      finishTalk(world, arrangeContent({ ...content, traits: content.traits.map((trait) => ({ ...trait, warmth: 0 })) }), cat, dan);
      return { feeling: cat.relationships[0]?.feeling, injured: [cat, dan].filter(({ injuredTicks }) => injuredTicks === 600), rng: world.rng };
    };
    const certain = { id: 'quarrel_chance', percent: 100 } as const;
    expect(talk([{ id: 'quarrel_chance', percent: -100 }]).feeling).toBe(5);
    expect(talk([certain])).toMatchObject({ feeling: -12, injured: [] });
    const settled = talk([certain, settle]);
    expect(settled.feeling).toBe(-6);
    expect(settled.injured).toHaveLength(1);
    expect(settled.injured[0]?.memories.at(-1)).toMatchObject({ code: 'brawl_injury' });
    // Only what happens by chance draws from the stream of the buildings.
    expect(talk([certain]).rng.buildings).toEqual(start().world.rng.buildings);
    expect(settled.rng.buildings).not.toEqual(start().world.rng.buildings);
  });

  it('extra_output: gives back some of what a recipe takes, for some of the pieces', () => {
    const cooked = (percent: number): { soups: number; turnips: number } => {
      const base: ContentPack = {
        ...marketContent,
        zones: pack.zones,
        modules: [],
        buildings: [{ ...hut, levelTable: { ...hut.levelTable, upkeep: [0, 0, 0, 0, 0] }, effects: everyLevel([{ id: 'extra_output', recipeId: 'recipe.soup', itemId: 'item.turnip', quantity: 1, percent }]) }],
        activities: [...marketContent.activities, ...districtContent.activities.slice(-1)],
        village: districtContent.village,
        caravan: { ...marketContent.caravan, intervalTicks: 1_000_000 },
      };
      const simulation = new Simulation({ seed: 3, population: 4, content: base, treasury: 0, stock: { 'item.turnip': 300 } });
      runTicks(simulation, 400);
      const count = (type: string): number => simulation.economyReports.filter((entry) => entry.type === type && 'recipeId' in entry && entry.recipeId === 'recipe.soup').length;
      return { soups: count('crafted'), turnips: simulation.world.stock['item.turnip'] ?? 0 };
    };
    const always = cooked(100);
    expect(always.soups).toBeGreaterThan(20);
    expect(always.turnips).toBeGreaterThanOrEqual(300 - always.soups * 2);
    const sometimes = cooked(25);
    expect(sometimes.turnips).toBeLessThan(300 - sometimes.soups * 2);
    expect(sometimes.turnips).toBeGreaterThan(300 - sometimes.soups * 3);
  });

  it('extra_loot: every won expedition brings more, and the news says so', () => {
    const easy = (effects: readonly PlaceEffect[]): ContentPack => ({
      ...arranged(effects),
      activities: [...pack.activities, ...guildContent.activities.slice(-2)],
      traits: [...pack.traits, ...guildContent.traits.slice(-1)],
      items: guildContent.items,
      dungeons: guildContent.dungeons.map((dungeon) => ({ ...dungeon, dangerRating: 1, pressureRiseTicks: 5000 })),
      cast: pack.cast.map((member) => ({ ...member, traits: ['trait.bold'] })),
    });
    const loot = (effects: readonly PlaceEffect[]): number => {
      const simulation = new Simulation({ seed: 2, population: 4, content: easy(effects), treasury: 50 });
      give(simulation, { type: 'postBounty', dungeonId: 'dungeon.pit', reward: 9, minPartySize: 1 });
      runTicks(simulation, 40);
      const [, back] = simulation.expeditionReports;
      expect(back).toMatchObject({ type: 'returned', outcome: 'success' });
      const bones = back?.type === 'returned' ? (back.loot['item.bone'] ?? 0) : 0;
      expect(simulation.world.stock['item.bone'] ?? 0).toBe(bones);
      return bones;
    };
    expect(loot([{ id: 'extra_loot', itemId: 'item.bone', quantity: 4 }])).toBe(loot([]) + 4);
  });

  it('drill: teaches those below a value, who overrate themselves unless someone knows better', () => {
    const drill: PlaceEffect = { id: 'drill', jobIds: ['job.chief'], training: { 'skill.lead': 30 }, belowValue: 25, unguidedNerve: 70 };
    const content: ContentPack = { ...arranged([drill]), activities: districtContent.activities, dungeons: guildContent.dungeons };
    const play = (packed: ContentPack): number[] => {
      const simulation = start(packed);
      runTicks(simulation, 300);
      return simulation.world.people.map(({ skills }) => skills['skill.lead']?.value ?? 0);
    };
    // The last lesson below 25 is worth two points.
    expect(play(content)).toEqual([26, 4, 4, 4]);
    expect(play({ ...content, buildings: pack.buildings })).toEqual([20, 4, 4, 4]);

    const simulation = start(content);
    const world = worldOf(simulation);
    const sim = arrangeContent(content);
    const danger = (): number => {
      const [ann] = world.people;
      const bounty = { id: 1, dungeonId: 'dungeon.pit', reward: 5, minPartySize: 1, postedAtTick: 0, volunteerIds: [] } as const;
      const reasons = ann ? weighBounty(world, sim, ann, { ...bounty, volunteerIds: [] }, placeEffects(world, sim)) : [];
      return reasons.find(({ code }) => code === 'danger')?.points ?? 0;
    };
    const unguided = danger();
    Object.assign(world.people[3]?.skills ?? {}, { 'skill.lead': { value: 25, xp: 0 } });
    expect(unguided - danger()).toBe(70);
  });

  it('is never decided by an ID in the engine', () => {
    const folder = new URL('../src/', import.meta.url);
    // Migrations name what old versions had.
    for (const name of readdirSync(folder).filter((entry) => entry !== 'migrations.ts')) {
      expect(readFileSync(new URL(name, folder), 'utf8'), name).not.toMatch(/['"`](building|module)\.[a-z]/);
    }
  });
});

describe('determinism and saves', () => {
  const lively: ContentPack = {
    ...withBuilders,
    activities: districtContent.activities,
    buildings: [
      { ...hut, levelTable: { ...hut.levelTable, upkeep: [10, 30, 30, 30, 30] }, effects: everyLevel([{ id: 'quarrel_chance', percent: 60 }, { id: 'activity_scores', scores: { 'activity.gossip': 40 } }]) },
      ...pack.buildings.slice(1),
    ],
    modules: [
      makeModule('module.oven', [{ id: 'settle_quarrels', feelingPercent: 50, injuryPercent: 80, injuredTicks: 20 }]),
      makeModule('module.bell', [{ id: 'extra_relief', activityId: 'activity.gossip', needId: 'need.talk', points: 50 }]),
    ],
  };
  const play = (simulation: Simulation, until: number): void => {
    while (simulation.world.tick < until) {
      const { tick } = simulation.world;
      if (tick % 70 === 10) {
        simulation.enqueue((tick - 10) % 210 === 0 ? raise() : install((tick - 10) % 210 === 70 ? 'module.oven' : 'module.bell'));
      }
      if (tick === 500 || tick === 900) {
        simulation.enqueue({ type: 'dismiss', personId: 1 });
        simulation.enqueue({ type: 'appoint', personId: 1, jobId: 'job.chief', mandateScope: 'village', budgetCap: 60, riskTolerance: 1 });
      }
      runTicks(simulation, 1);
    }
  };

  it('matches the stored reference hash, whatever the order of entries in content, and replays', () => {
    const run = start(lively, 35);
    play(run, 1500);
    expect(coinsHeld(run)).toBe(run.world.moneyIssued);
    expect(new Set(run.districtReports.map(({ type }) => type))).toEqual(new Set(['upgraded', 'installed', 'unpaid']));
    /** As in determinism.test.ts: changes only together with behaviour or the state shape, on purpose. */
    expect(run.hash()).toBe('e8e75f46f4683594');

    const reworded = lively.modules.map((entry) => ({ ...entry, label: 'Other', notes: 'Other.', play: entry.play && { ...entry.play, about: 'Other.' } }));
    const shuffled = start({ ...lively, buildings: [...lively.buildings].reverse().map((entry) => ({ ...entry, about: 'Other.' })), modules: reworded.reverse() }, 35);
    play(shuffled, 1500);
    expect(shuffled.hash()).toBe(run.hash());
    const source = { seed: 5, population: 4, content: lively, treasury: 35, stock: { 'item.turnip': 10 } };
    expect(replay(source, run.commandLog, 1500).hash()).toBe(run.hash());
  });

  it('continues a save in the middle of works', () => {
    const original = start(lively);
    play(original, 15);
    expect(original.world.projects).toMatchObject([{ kind: 'upgrade', overseerId: 1 }]);
    original.pause();
    original.enqueue(install('module.bell', 2));
    const loaded = new Simulation({ save: original.exportSave(), content: lively });
    original.resume();
    loaded.resume();
    play(original, 700);
    play(loaded, 700);
    expect(loaded.hash()).toBe(original.hash());
  });
});

describe('the shipped buildings and modules', () => {
  it('older houses gain beds and cost upkeep only once they are raised', () => {
    const simulation = new Simulation({ seed: 1, population: 10, content: gameContent, treasury: 500, stock: { 'item.leather': 9 } });
    const world = worldOf(simulation);
    Object.assign(world.people[1]?.skills ?? {}, { 'skill.carpentry': { value: 30, xp: 0 } });
    expect(simulation.plotUpkeep()[7]).toBe(0);
    expect(give(simulation, { type: 'updateMandate', personId: 2, mandateScope: 'crew', budgetCap: 90, riskTolerance: 1 }, { type: 'queueUpgrade', plotId: 8, personId: 2 })).toEqual([null, null]);
    while (world.projects.length > 0) {
      runTicks(simulation, 1);
    }
    expect(world.plots[7]).toMatchObject({ buildingId: 'building.longhouse', level: 2 });
    expect(simulation.villageStats().beds).toBe(14);
    expect(simulation.plotUpkeep()[7]).toBe(2);
  });

  it('can all be ordered by someone of the starting jobs', () => {
    for (const { id: buildingId, zoneId, upgrade } of gameContent.buildings) {
      const modules = gameContent.modules.filter(({ play, attachesTo }) => play && attachesTo.includes(buildingId));
      for (const { jobIds, skillId, minSkill, moduleId } of [
        ...(upgrade ? [{ ...upgrade, minSkill: upgrade.steps[0].minSkill, moduleId: null }] : []),
        ...modules.flatMap(({ id, installedBy, play }) => (play ? [{ ...play, jobIds: installedBy, moduleId: id }] : [])),
      ]) {
        const jobId = jobIds.find((id) => gameContent.jobs.some((job) => job.id === id));
        const simulation = new Simulation({ seed: 1, population: 10, content: gameContent, treasury: 500, stock: { 'item.leather': 9, 'item.iron_ingot': 9 } });
        const world = worldOf(simulation);
        Object.assign(world.plots[0] ?? {}, { zoneId, buildingId });
        Object.assign(world.people[6] ?? {}, { traits: [], skills: { [skillId]: { value: minSkill, xp: 0 } } });
        give(simulation, { type: 'appoint', personId: 7, jobId: jobId ?? 'job.gone', mandateScope: 'crew', budgetCap: 200, riskTolerance: 1 });
        const order: Command = moduleId === null ? { type: 'queueUpgrade', plotId: 1, personId: 7 } : { type: 'queueModule', plotId: 1, moduleId, personId: 7 };
        expect(give(simulation, order), `${buildingId} ${moduleId}`).toEqual([null]);
      }
    }
  });
});
