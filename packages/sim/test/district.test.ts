import {
  type BuildingDef,
  content as gameContent,
  type ContentPack,
  type EventDef,
  HEAT_MAX as CONTENT_HEAT_MAX,
  type LevelTable,
  MAX_BUILDING_LEVEL as CONTENT_MAX_BUILDING_LEVEL,
} from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import {
  coinsInProjects,
  type Command,
  CommandError,
  HEAT_MAX,
  MAX_BUILDERS,
  MAX_BUILDING_LEVEL,
  MAX_PEOPLE,
  replay,
  Simulation,
  type WorldState,
} from '../src/index.ts';
import { districtContent, marketContent, runTicks, sameAtEveryLevel } from './fixture.ts';

const withBeds = (building: BuildingDef, beds: number): BuildingDef => ({
  ...building,
  levelTable: sameAtEveryLevel(beds, building.levelTable.heat[0]),
});

const start = (content: ContentPack = districtContent, population = 4, treasury = 100): Simulation =>
  new Simulation({ seed: 5, population, content, treasury, stock: { 'item.turnip': 10 } });

/** Nobody earns or spends anything by themselves, so every coin can be counted. */
const quiet: ContentPack = {
  ...districtContent,
  activities: districtContent.activities.filter(({ effect }) => effect?.id !== 'mint_coins'),
  jobs: districtContent.jobs.map((job) => ({ ...job, activityScores: {}, dailyWage: 0 })),
  traits: districtContent.traits.map((trait) => ({ ...trait, activityScores: {} })),
  routines: [{ id: 'routine.plain', label: 'Plain', blocks: [{ startTick: 0, activityScores: {} }] }],
};
/** And nobody builds, so projects stand still. */
const idle: ContentPack = {
  ...quiet,
  activities: quiet.activities.filter(({ effect }) => effect?.id !== 'build_project'),
  buildings: quiet.buildings,
};

const coinsHeld = ({ world }: Simulation): number =>
  world.treasury +
  world.caravanReserve +
  coinsInProjects(world) +
  world.people.reduce((sum, { purse }) => sum + purse, 0);

const order = (simulation: Simulation, ...commands: Command[]): void => {
  for (const command of commands) {
    simulation.enqueue(command);
  }
};
const zone = (plotId: number, zoneId: 'zone.home' | 'zone.craft'): Command => ({ type: 'setZone', plotId, zoneId });
const build = (plotId: number, buildingId: 'building.hut' | 'building.kiln'): Command => ({
  type: 'queueBuild',
  plotId,
  buildingId,
});
const cancel = (plotId: number): Command => ({ type: 'cancelBuild', plotId });
const rejections = (simulation: Simulation): unknown[] =>
  simulation.commandLog.map(({ rejected }) => rejected ?? null);
const buildersIn = ({ world }: Simulation): number[] =>
  world.people.flatMap(({ id, activityId }) => (activityId === 'activity.raise' ? [id] : []));

describe('the land', () => {
  it('has places and links as numbers, and the buildings that stand from the start', () => {
    const plot = { zoneId: null, buildingId: null, level: 1, moduleIds: [], wear: 0, roadTo: [], riverTo: [] };
    expect(start().world.plots).toEqual([
      { ...plot, id: 1, x: 0, y: 0, roadTo: [2] },
      { id: 2, x: 1, y: 0, zoneId: 'zone.home', buildingId: 'building.hut', level: 1, moduleIds: [], wear: 0, roadTo: [1, 3], riverTo: [] },
      { ...plot, id: 3, x: 2, y: 0, roadTo: [2], riverTo: [6] },
      { ...plot, id: 4, x: 0, y: 1 },
      { ...plot, id: 5, x: 1, y: 1 },
      { ...plot, id: 6, x: 2, y: 1, riverTo: [3] },
    ]);
  });

  it('works out heat from what is on a plot and half of the buildings next to it, in whole numbers', () => {
    // Base 10/0/10, road 8/6/0, river 4/0/4, home 4/2/-2, hut 6/3/-5 and next to it 3/1/-2.
    expect(start().plotHeat()).toEqual([
      { landValue: 21, noise: 7, hazard: 8 },
      { landValue: 28, noise: 11, hazard: 3 },
      { landValue: 25, noise: 7, hazard: 12 },
      { landValue: 10, noise: 0, hazard: 10 },
      { landValue: 13, noise: 1, hazard: 8 },
      { landValue: 14, noise: 0, hazard: 14 },
    ]);
    expect(start().villageStats()).toEqual({ population: 4, beds: 4, buildings: 1, averageHazard: 9 });
  });

  it('keeps heat from 0 to its limit', () => {
    const extreme: ContentPack = {
      ...districtContent,
      buildings: districtContent.buildings.map((building) => ({
        ...building,
        levelTable: sameAtEveryLevel(0, { landValue: 500, noise: 0, hazard: -500 }),
      })),
    };
    expect(HEAT_MAX).toBe(CONTENT_HEAT_MAX);
    expect(start(extreme).plotHeat()[0]).toEqual({ landValue: HEAT_MAX, noise: 6, hazard: 0 });
  });
});

describe('building levels and modules', () => {
  const grades = {
    beds: [4, 5, 6, 7, 9],
    moduleSlots: [1, 2, 3, 4, 5],
    upkeep: [0, 1, 2, 3, 4],
    heat: [1, 2, 3, 4, 5].map((level) => ({ landValue: 6 * level, noise: 3, hazard: -5 })),
  } as unknown as LevelTable;
  const graded: ContentPack = {
    ...idle,
    buildings: idle.buildings.map((building) => ({ ...building, levelTable: grades })),
    modules: [
      {
        id: 'module.oven',
        label: 'Oven',
        attachesTo: ['building.hut'],
        installedBy: ['job.chief'],
        otherInstallers: [],
        status: 'planned',
        effect: 'Warm.',
        tradeOff: 'Smoky.',
        notes: 'None.',
        play: null,
      },
    ],
  };
  /** Without works, which have tests of their own. */
  const raised = (level: number): Simulation => {
    const simulation = start(graded);
    Object.assign((simulation.world as WorldState).plots[1] ?? {}, { level, moduleIds: ['module.oven'] });
    return simulation;
  };

  it('beds and heat follow the level through the table', () => {
    expect(MAX_BUILDING_LEVEL).toBe(CONTENT_MAX_BUILDING_LEVEL);
    expect([1, 2, 3, 4, 5].map((level) => raised(level).villageStats().beds)).toEqual([4, 5, 6, 7, 9]);
    const landValue = (level: number): (number | undefined)[] =>
      raised(level).plotHeat().slice(0, 2).map((heat) => heat.landValue);
    expect(landValue(1)).toEqual([21, 28]);
    expect(landValue(5)).toEqual([33, 52]);
  });

  it('survive saving, and the hash covers both', () => {
    const simulation = raised(3);
    const loaded = new Simulation({ save: simulation.exportSave(), content: graded });
    expect(loaded.repairs).toEqual([]);
    expect(loaded.world.plots[1]).toMatchObject({ level: 3, moduleIds: ['module.oven'] });
    expect(loaded.hash()).toBe(simulation.hash());
    expect(new Set([start(graded), raised(1), raised(3)].map((run) => run.hash())).size).toBe(3);
  });

  it('do not depend on the words of a module, a building or a planned entry', () => {
    const reworded: ContentPack = {
      ...graded,
      buildings: graded.buildings.map((building) => ({ ...building, label: 'Other' })),
      modules: graded.modules.map((entry) => ({ ...entry, label: 'Other', effect: 'Other.', notes: 'Other.' })),
      planned: gameContent.planned,
    };
    const [one, other] = [graded, reworded].map((content) => {
      const simulation = start(content);
      runTicks(simulation, 300);
      return simulation.hash();
    });
    expect(one).toBe(other);
  });

  it('go with a building or module that content no longer has', () => {
    const save = raised(3).exportSave();
    const bare = new Simulation({ save, content: { ...graded, modules: [] } });
    expect(bare.repairs).toEqual([{ type: 'moduleRemoved', plotId: 2, moduleId: 'module.oven' }]);
    expect(bare.world.plots[1]).toMatchObject({ buildingId: 'building.hut', level: 3, moduleIds: [] });
    const gone = new Simulation({ save, content: { ...graded, buildings: [] } });
    expect(gone.world.plots[1]).toMatchObject({ buildingId: null, level: 1, moduleIds: [] });
    expect(() => gone.exportSave()).not.toThrow();
  });

  it('planned zones, buildings and jobs cannot be used in orders', () => {
    const simulation = new Simulation({ seed: 1, population: 10, content: gameContent, treasury: 999 });
    const before = structuredClone(simulation.world.plots);
    for (const [command, code] of [
      [{ type: 'setZone', plotId: 1, zoneId: 'zone.agrarian' }, 'unknown_zone'],
      [{ type: 'queueBuild', plotId: 1, buildingId: 'building.courthouse' }, 'unknown_building'],
      [{ type: 'appoint', personId: 9, jobId: 'job.treasurer', mandateScope: 'self', budgetCap: 0, riskTolerance: 1 }, 'unknown_job'],
    ] as const) {
      let refused: unknown = null;
      try {
        simulation.enqueue(command);
      } catch (error) {
        refused = (error as CommandError).code;
      }
      expect(refused).toBe(code);
    }
    expect(simulation.world.plots).toEqual(before);
  });
});

describe('orders about plots', () => {
  it('zone a plot for free, and hold the costs of a building', () => {
    const simulation = start(idle);
    order(simulation, zone(4, 'zone.home'), build(4, 'building.hut'));
    runTicks(simulation, 1);
    expect(rejections(simulation)).toEqual([null, null]);
    expect(simulation.world).toMatchObject({ treasury: 89, moneyIssued: 100, stock: { 'item.turnip': 7 } });
    expect(simulation.world.projects).toEqual([
      { plotId: 4, kind: 'build', buildingId: 'building.hut', moduleId: null, replacesId: null, overseerId: null, coins: 11, goods: { 'item.turnip': 3 }, workDone: 0, workTicks: 30 },
    ]);
    expect(coinsHeld(simulation)).toBe(100);
  });

  it('are refused with a reason, and then change nothing', () => {
    const simulation = start(idle, 4, 15);
    const cases: [Command, string | null][] = [
      [build(4, 'building.hut'), 'zone_mismatch'],
      [zone(4, 'zone.craft'), null],
      [build(4, 'building.hut'), 'zone_mismatch'],
      [build(4, 'building.kiln'), 'insufficient_treasury'],
      [cancel(4), 'no_project'],
      [zone(2, 'zone.craft'), 'plot_occupied'],
      [build(2, 'building.hut'), 'plot_occupied'],
      [cancel(2), 'no_project'],
      [zone(4, 'zone.home'), null],
      [build(4, 'building.hut'), null],
      [build(4, 'building.hut'), 'plot_occupied'],
      [zone(4, 'zone.craft'), 'plot_occupied'],
    ];
    order(simulation, ...cases.map(([command]) => command));
    runTicks(simulation, 1);
    expect(rejections(simulation)).toEqual(cases.map(([, code]) => code));
    expect(simulation.world).toMatchObject({ treasury: 4, projects: [{ plotId: 4 }] });

    const poor = start(idle);
    poor.world.stock['item.turnip'] = 2;
    order(poor, zone(4, 'zone.home'), build(4, 'building.hut'));
    runTicks(poor, 1);
    expect(rejections(poor)).toEqual([null, 'insufficient_stock']);
    expect(poor.world).toMatchObject({ treasury: 100, stock: { 'item.turnip': 2 }, projects: [] });
  });

  it.each<[Command, string]>([
    [zone(7, 'zone.home'), 'unknown_plot'],
    [zone(1.5, 'zone.home'), 'unknown_plot'],
    [cancel(0), 'unknown_plot'],
    [{ type: 'setZone', plotId: 1, zoneId: 'zone.gone' }, 'unknown_zone'],
    [{ type: 'queueBuild', plotId: 1, buildingId: 'building.gone' }, 'unknown_building'],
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

  it('give back what was not spent yet when a building is cancelled', () => {
    const simulation = start(idle);
    order(simulation, zone(4, 'zone.home'), build(4, 'building.hut'));
    runTicks(simulation, 1);
    const [project] = (simulation.world as WorldState).projects;
    if (project) {
      project.workDone = 10;
    }
    order(simulation, cancel(4));
    runTicks(simulation, 1);
    // Two thirds of 11 coins and 3 turnips, rounded down.
    expect(simulation.world).toMatchObject({
      treasury: 96,
      moneyIssued: 96,
      stock: { 'item.turnip': 9 },
      projects: [],
    });
    expect(coinsHeld(simulation)).toBe(96);
  });

  it('give everything back before any work is done', () => {
    const simulation = start(idle);
    order(simulation, zone(4, 'zone.home'), build(4, 'building.hut'), cancel(4));
    runTicks(simulation, 1);
    expect(simulation.world).toMatchObject({ treasury: 100, moneyIssued: 100, stock: { 'item.turnip': 10 } });
  });
});

describe('building', () => {
  it('is something people choose, a few at a time, and each adds one tick of work per tick', () => {
    const simulation = start(quiet, 8);
    order(simulation, zone(4, 'zone.home'), build(4, 'building.hut'));
    runTicks(simulation, 1);
    expect(buildersIn(simulation)).toHaveLength(MAX_BUILDERS);
    expect(simulation.world.people[1]?.reasons).toEqual([
      { code: 'base', contentId: null, personId: null, points: 2000 },
      { code: 'crowded', contentId: null, personId: null, points: -60 },
    ]);
    runTicks(simulation, 9);
    expect(simulation.world.projects[0]?.workDone).toBe(27);
    runTicks(simulation, 1);
    expect(simulation.world.projects).toEqual([]);
    expect(simulation.world.plots[3]?.buildingId).toBe('building.hut');
    expect(simulation.districtReports).toEqual([
      { type: 'built', tick: 10, plotId: 4, buildingId: 'building.hut' },
    ]);
    // The coins are spent outside, and everyone found something else to do.
    expect(simulation.world).toMatchObject({ treasury: 89, moneyIssued: 89 });
    expect(buildersIn(simulation)).toEqual([]);
    expect(simulation.villageStats()).toMatchObject({ beds: 8, buildings: 2 });
  });

  it('goes on with the next project in the order in which they were given', () => {
    const simulation = start(quiet);
    order(simulation, zone(4, 'zone.craft'), zone(1, 'zone.home'), build(4, 'building.kiln'), build(1, 'building.hut'));
    runTicks(simulation, 10);
    expect(simulation.world.projects).toMatchObject([{ plotId: 4, workDone: 27 }, { plotId: 1, workDone: 0 }]);
    runTicks(simulation, 30);
    expect(simulation.districtReports.map(({ type }) => type)).toEqual(['built', 'built']);
    expect(simulation.world).toMatchObject({ treasury: 69, moneyIssued: 69 });
  });

  it('stops at once when the only project is cancelled', () => {
    const simulation = start(quiet);
    order(simulation, zone(4, 'zone.craft'), build(4, 'building.kiln'));
    runTicks(simulation, 3);
    expect(buildersIn(simulation)).toHaveLength(3);
    order(simulation, cancel(4));
    runTicks(simulation, 1);
    expect(buildersIn(simulation)).toEqual([]);
    expect(simulation.world.people.every(({ activityId }) => activityId !== null)).toBe(true);
  });

  it('is not for the injured when something else appeals more', () => {
    const simulation = start(quiet);
    for (const person of (simulation.world as WorldState).people) {
      person.injuredTicks = 50;
    }
    order(simulation, zone(4, 'zone.home'), build(4, 'building.hut'));
    runTicks(simulation, 5);
    expect(buildersIn(simulation)).toEqual([]);
  });
});

describe('settlement tiers', () => {
  it('rise and fall once per day with people, buildings and hazard', () => {
    const simulation = start(quiet);
    order(simulation, zone(5, 'zone.home'), build(5, 'building.hut'));
    runTicks(simulation, 100);
    expect(simulation.world.tierId).toBe('tier.camp');
    runTicks(simulation, 1);
    expect(simulation.world.tierId).toBe('tier.hamlet');
    const [, second] = (simulation.world as WorldState).plots;
    if (second) {
      second.buildingId = null;
    }
    runTicks(simulation, 100);
    expect(simulation.world.tierId).toBe('tier.camp');
    expect(simulation.districtReports.slice(1)).toEqual([
      { type: 'tierChanged', tick: 100, from: 'tier.camp', to: 'tier.hamlet' },
      { type: 'tierChanged', tick: 200, from: 'tier.hamlet', to: 'tier.camp' },
    ]);
  });
});

describe('living events', () => {
  const withEvent = (
    effect: EventDef['effect'],
    change: Partial<EventDef> = {},
    base: ContentPack = quiet,
  ): ContentPack => ({
    ...base,
    events: [
      { id: 'event.test', label: 'Test', chance: 100, chancePerHazard: 0, minTierId: null, effect, ...change },
    ],
  });
  const report = { type: 'event', tick: 50, eventId: 'event.test', coins: 0, goodsLost: {}, pressure: 0, newcomer: null };

  it('bring newcomers with a name, traits and no job, while there are beds', () => {
    const simulation = start(
      {
        ...withEvent({ id: 'welcome_newcomer' }),
        buildings: quiet.buildings.map((building) => withBeds(building, 6)),
      },
      4,
    );
    runTicks(simulation, 51);
    const person = simulation.world.people[4];
    expect(person).toMatchObject({ id: 5, alive: true, purse: 0, activityId: null, routineId: 'routine.plain' });
    expect(person?.memories).toEqual([{ tick: 50, code: 'arrived', personId: null }]);
    expect(Object.values(person?.needs ?? {}).every((level) => level <= 5000)).toBe(true);
    expect(simulation.districtReports).toEqual([{ ...report, newcomer: { id: 5, name: person?.name } }]);
    expect(() => simulation.exportSave()).not.toThrow();
    runTicks(simulation, 300);
    // Six beds, and every name is used once.
    expect(simulation.world.people).toHaveLength(6);
    expect(simulation.world.people.slice(4).map(({ name }) => name).sort()).toEqual(['Yan', 'Zoe']);
    expect(simulation.world.people.every(({ activityId }) => activityId !== null)).toBe(true);
  });

  it('bring nobody beyond the limit of the tier or of the world', () => {
    const roomy: ContentPack = {
      ...withEvent({ id: 'welcome_newcomer' }),
      buildings: quiet.buildings.map((building) => withBeds(building, 500)),
    };
    const camp = start(roomy, 6);
    runTicks(camp, 300);
    expect(camp.world.people.map(({ name }) => name).slice(6)).toHaveLength(1);

    const unlimited = {
      ...roomy,
      tiers: roomy.tiers.slice(0, 1).map((tier) => ({ ...tier, populationLimit: 500 })),
    };
    const world = start(unlimited, MAX_PEOPLE - 1);
    runTicks(world, 300);
    expect(world.world.people).toHaveLength(MAX_PEOPLE);
  });

  it('tax the purses of the living, without new coins', () => {
    const simulation = start(withEvent({ id: 'tax_purses', percent: 25 }));
    const { people } = simulation.world as WorldState;
    people.forEach((person, index) => (person.purse = [10, 3, 0, 8][index] ?? 0));
    const world = simulation.world as WorldState;
    world.treasury -= 21;
    runTicks(simulation, 51);
    expect(people.map(({ purse }) => purse)).toEqual([8, 3, 0, 6]);
    expect(world).toMatchObject({ treasury: 83, moneyIssued: 100 });
    expect(simulation.districtReports).toEqual([{ ...report, coins: 4 }]);
  });

  it('mint a toll that grows with the land value along the road', () => {
    const simulation = start(withEvent({ id: 'mint_toll', coins: 5, landValuePerCoin: 10 }));
    runTicks(simulation, 51);
    // 21 + 28 + 25 along the road.
    expect(simulation.world).toMatchObject({ treasury: 112, moneyIssued: 112 });
    expect(coinsHeld(simulation)).toBe(112);
  });

  it('never take more goods than there are, and then do not happen', () => {
    const simulation = start(withEvent({ id: 'lose_stock', itemIds: ['item.turnip'], maxQuantity: 3 }));
    runTicks(simulation, 1500);
    expect(simulation.world.stock).toEqual({ 'item.turnip': 0 });
    const lost = simulation.districtReports.map((entry) => (entry.type === 'event' ? entry.goodsLost['item.turnip'] : 0));
    expect(lost.reduce<number>((sum, quantity) => sum + (quantity ?? 0), 0)).toBe(10);
    expect(lost.every((quantity) => quantity !== undefined && quantity >= 1 && quantity <= 3)).toBe(true);
  });

  it('raise the pressure of a dungeon up to its limit', () => {
    const omen: ContentPack = {
      ...gameContent,
      events: gameContent.events
        .filter(({ id }) => id === 'event.monster_omen')
        .map((event) => ({ ...event, chance: 100 })),
    };
    const simulation = new Simulation({ seed: 5, population: 5, content: omen });
    runTicks(simulation, 1200 * 9);
    expect(simulation.world.dungeonPressure).toEqual({ 'dungeon.thornwald_cellar': 100 });
    const rises = simulation.districtReports.flatMap((entry) => (entry.type === 'event' ? [entry.pressure] : []));
    expect(rises.slice(0, 4)).toEqual([15, 15, 15, 15]);
    expect(rises.every((rise) => rise > 0 && rise <= 15)).toBe(true);
  });

  it('wait for their tier, and come more often to a dangerous place', () => {
    const effect = { id: 'mint_toll', coins: 1, landValuePerCoin: 1000 } as const;
    const early = start(withEvent(effect, { minTierId: 'tier.hamlet' }));
    runTicks(early, 500);
    expect(early.districtReports).toEqual([]);

    const count = (chancePerHazard: number): number => {
      const simulation = start(withEvent(effect, { chance: 10, chancePerHazard }));
      runTicks(simulation, 50 * 200);
      return simulation.districtReports.length;
    };
    // 10 percent, and with an average hazard of 9, 55 percent.
    expect(count(0)).toBeGreaterThan(8);
    expect(count(0)).toBeLessThan(35);
    expect(count(5)).toBeGreaterThan(85);
    expect(count(5)).toBeLessThan(135);
  });
});

describe('determinism and saves', () => {
  const eventful: ContentPack = {
    ...districtContent,
    buildings: districtContent.buildings.map((building) => withBeds(building, building.levelTable.beds[0] * 2)),
    tiers: districtContent.tiers.map((tier) => ({ ...tier, maxHazard: 100 })),
    events: [
      { id: 'event.guest', label: 'Guest', chance: 30, chancePerHazard: 0, minTierId: null, effect: { id: 'welcome_newcomer' } },
      { id: 'event.tax', label: 'Tax', chance: 20, chancePerHazard: 0, minTierId: null, effect: { id: 'tax_purses', percent: 50 } },
      { id: 'event.theft', label: 'Theft', chance: 10, chancePerHazard: 1, minTierId: null, effect: { id: 'lose_stock', itemIds: ['item.turnip'], maxQuantity: 2 } },
      { id: 'event.toll', label: 'Toll', chance: 20, chancePerHazard: 0, minTierId: 'tier.hamlet', effect: { id: 'mint_toll', coins: 2, landValuePerCoin: 20 } },
    ],
  };
  const play = (simulation: Simulation, ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      const { tick } = simulation.world;
      if (tick % 20 === 0) {
        const plotId = ((tick / 20) % 6) + 1;
        order(
          simulation,
          zone(plotId, plotId % 2 === 0 ? 'zone.home' : 'zone.craft'),
          build(plotId, plotId % 2 === 0 ? 'building.hut' : 'building.kiln'),
          ...(tick % 140 === 0 ? [cancel(plotId)] : []),
        );
      }
      runTicks(simulation, 1);
    }
  };

  it('matches the stored reference hash, whatever the order of entries in content, and replays', () => {
    const run = start(eventful);
    play(run, 1500);
    expect(new Set(run.districtReports.map((entry) => (entry.type === 'event' ? entry.eventId : entry.type))).size).toBe(6);
    expect(coinsHeld(run)).toBe(run.world.moneyIssued);
    /** As in determinism.test.ts: changes only together with behaviour or the state shape, on purpose. */
    expect(run.hash()).toBe('1bf7259ee3e30188');

    const shuffled = start({
      ...eventful,
      zones: [...eventful.zones].reverse(),
      buildings: [...eventful.buildings].reverse(),
      events: [...eventful.events].reverse(),
    });
    play(shuffled, 1500);
    expect(shuffled.hash()).toBe(run.hash());

    const source = { seed: 5, population: 4, content: eventful, treasury: 100, stock: { 'item.turnip': 10 } };
    expect(replay(source, run.commandLog, 1500).hash()).toBe(run.hash());
  });

  it('continues a save in the middle of a building', () => {
    const original = start(eventful);
    play(original, 50);
    expect(original.world.projects.some(({ workDone }) => workDone > 0)).toBe(true);
    original.pause();
    order(original, zone(6, 'zone.home'), cancel(3));
    const loaded = new Simulation({ save: original.exportSave(), content: eventful });
    expect(loaded.pendingCommandCount).toBe(original.pendingCommandCount);
    original.resume();
    loaded.resume();
    play(original, 600);
    play(loaded, 600);
    expect(loaded.hash()).toBe(original.hash());
  });

  it('survives content that is gone: refunds projects, clears plots and starts from the first tier', () => {
    const simulation = start(idle);
    order(simulation, zone(4, 'zone.craft'), zone(1, 'zone.home'), build(4, 'building.kiln'), build(1, 'building.hut'));
    runTicks(simulation, 2);
    (simulation.world as WorldState).tierId = 'tier.hamlet';
    const save = simulation.exportSave();

    const loaded = new Simulation({
      save,
      content: {
        ...idle,
        zones: idle.zones.filter(({ id }) => id !== 'zone.craft'),
        buildings: [],
        tiers: idle.tiers.slice(0, 1),
      },
    });
    expect(loaded.repairs).toEqual([
      { type: 'buildingRemoved', buildingId: 'building.hut' },
      { type: 'buildingRemoved', buildingId: 'building.kiln' },
      { type: 'zoneRemoved', zoneId: 'zone.craft' },
      { type: 'tierRemoved', tierId: 'tier.hamlet' },
    ]);
    expect(loaded.world).toMatchObject({ treasury: 100, moneyIssued: 100, stock: { 'item.turnip': 10 }, projects: [], tierId: 'tier.camp' });
    expect(loaded.world.plots.map(({ zoneId, buildingId }) => [zoneId, buildingId])).toEqual([
      ['zone.home', null], ['zone.home', null], [null, null], [null, null], [null, null], [null, null],
    ]);
    loaded.resume();
    runTicks(loaded, 120);
    expect(() => loaded.exportSave()).not.toThrow();

    const withoutTurnips = new Simulation({ save, content: { ...idle, items: marketContent.items.slice(0, 1) } });
    expect(withoutTurnips.world.projects.map(({ goods }) => goods)).toEqual([{}, {}]);
  });
});
