import { describe, expect, it } from 'vitest';
import {
  type BuildingDef,
  type ContentPack,
  content,
  type ModuleDef,
  type ModulePlay,
  type PlaceEffect,
  validateContent,
} from '../src/index.ts';

const flat = { landValue: 0, noise: 0, hazard: 0 } as const;
const later = {
  label: 'Later',
  branch: 'Test',
  minRank: 1,
  status: 'planned',
  effect: 'Some.',
  tradeOff: 'Some.',
  notes: 'Some.',
} as const;

/** The smallest pack that uses every kind of entry. */
const valid = {
  activities: [
    {
      id: 'activity.test',
      label: 'Test',
      minTicks: 1,
      maxTicks: 2,
      baseScore: 1,
      workPriorityScore: 0,
      injuredScore: -1,
      relief: { 'need.test': 1 },
      needsCompany: false,
      allowsCompany: true,
      effect: null,
      training: {},
    },
    {
      id: 'activity.wait',
      label: 'Wait',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'join_party' },
      training: {},
    },
    {
      id: 'activity.away',
      label: 'Away',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'be_away' },
      training: {},
    },
    {
      id: 'activity.cook',
      label: 'Cook',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'run_recipe', kind: 'craft' },
      training: {},
    },
    {
      id: 'activity.unpick',
      label: 'Unpick',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'run_recipe', kind: 'dismantle' },
      training: {},
    },
    {
      id: 'activity.raise',
      label: 'Raise',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'build_project' },
      training: {},
    },
  ],
  items: [
    { id: 'item.soup', label: 'Soup', basePrice: 9, tier: 5, targetStock: 1 },
    { id: 'item.turnip', label: 'Turnip', basePrice: 2, tier: 1, targetStock: 3 },
  ],
  needs: [{ id: 'need.test', label: 'Test', risePerTick: 1 }],
  traits: [{ id: 'trait.test', label: 'Test', activityScores: { 'activity.test': -5 }, warmth: -1, effects: [] }],
  jobs: [{ id: 'job.test', label: 'Test', activityScores: {}, readiness: 1, craftTier: 5, dailyWage: 1, appoints: 'job.test', training: {} }],
  routines: [{ id: 'routine.test', label: 'Test', blocks: [{ startTick: 0, activityScores: {} }] }],
  recipes: [
    {
      id: 'recipe.soup',
      label: 'Soup',
      kind: 'craft',
      inputs: [{ itemId: 'item.turnip', quantity: 2 }],
      outputs: [{ itemId: 'item.soup', quantity: 1 }],
      workTicks: 1,
      jobIds: ['job.test'],
      minTier: 5,
      skillId: null,
      training: {},
    },
    {
      id: 'recipe.strain_soup',
      label: 'Strain soup',
      kind: 'dismantle',
      inputs: [{ itemId: 'item.soup', quantity: 1 }],
      outputs: [{ itemId: 'item.turnip', quantity: 2 }],
      workTicks: 1,
      jobIds: ['job.test'],
      minTier: 1,
      skillId: null,
      training: {},
    },
  ],
  caravan: {
    intervalTicks: 1,
    goodsPerVisit: 1,
    buys: ['item.soup'],
    sells: ['item.turnip'],
    buyPercent: 99,
    sellPercent: 101,
    maxQuantity: 1,
    reserve: 1,
    maxTreasuryPercent: 100,
    training: {},
  },
  dungeons: [
    {
      id: 'dungeon.test',
      label: 'Test',
      dangerRating: 1,
      maxPressure: 1,
      pressureRiseTicks: 1,
      pressureRelief: 0,
      travelTicks: 1,
      minDelveTicks: 1,
      maxDelveTicks: 2,
      lootTable: [{ itemId: 'item.turnip', minQty: 1, maxQty: 2, weight: 1 }],
      training: {},
    },
  ],
  zones: [{ id: 'zone.test', label: 'Test', heat: { landValue: 1, noise: 0, hazard: -1 } }],
  buildings: [
    {
      id: 'building.test',
      label: 'Test',
      zoneId: 'zone.test',
      coinCost: 1,
      stockCost: [{ itemId: 'item.turnip', quantity: 1 }],
      workTicks: 1,
      levelTable: {
        beds: [0, 0, 0, 0, 1],
        moduleSlots: [0, 1, 1, 1, 1],
        upkeep: [0, 0, 0, 0, 0],
        heat: [flat, flat, flat, flat, flat],
      },
      effects: [[], [], [], [], []],
      upgrade: null,
      about: null,
    },
  ],
  modules: [
    {
      id: 'module.test',
      label: 'Test',
      attachesTo: ['building.test', 'zone.later'],
      installedBy: ['job.later'],
      otherInstallers: ['Owner'],
      status: 'planned',
      effect: 'Helps `job.test`.',
      tradeOff: 'Costs.',
      notes: 'See `craft.later`.',
      play: null,
    },
  ],
  planned: {
    jobs: [{ id: 'job.later', ...later }],
    zones: [{ id: 'zone.later', ...later }],
    buildings: [{ id: 'building.later', ...later, status: 'deferred' }],
    crafts: [{ id: 'craft.later', ...later, status: 'deferred' }],
  },
  tiers: [
    { id: 'tier.test', label: 'Test', minPopulation: 0, minBuildings: 0, maxHazard: 100, populationLimit: 5 },
    { id: 'tier.larger', label: 'Larger', minPopulation: 5, minBuildings: 1, maxHazard: 9, populationLimit: 9 },
  ],
  village: {
    columns: 2,
    rows: 2,
    roads: [[1, 2], [2, 4]],
    rivers: [[3, 4]],
    start: [{ plotId: 1, buildingId: 'building.test' }],
    baseHeat: { landValue: 1, noise: 0, hazard: 1 },
    roadHeat: { landValue: 1, noise: 1, hazard: 0 },
    riverHeat: { landValue: 1, noise: 0, hazard: 1 },
  },
  newcomers: { names: ['Cat'], traitIds: ['trait.test'], maxTraits: 1, routineIds: ['routine.test'] },
  events: [
    {
      id: 'event.test',
      label: 'Test',
      chance: 60,
      chancePerHazard: 1,
      minTierId: 'tier.larger',
      effect: { id: 'welcome_newcomer' },
    },
  ],
  eventIntervalTicks: 5,
  cast: [
    {
      id: 'cast.ann',
      name: 'Ann',
      traits: ['trait.test'],
      routineId: 'routine.test',
      skills: {},
      role: {
        jobId: 'job.test',
        appointedBy: null,
        mandateScope: 'crew',
        budgetCap: 1,
        riskTolerance: 1,
      },
    },
    {
      id: 'cast.ben',
      name: 'Ben',
      traits: [],
      routineId: 'routine.test',
      skills: {},
      role: {
        jobId: 'job.test',
        appointedBy: 'cast.ann',
        mandateScope: 'self',
        budgetCap: 0,
        riskTolerance: 0,
      },
    },
  ],
  ticksPerDay: 10,
  stats: [{ id: 'stat.test', label: 'Test', short: 'TST' }],
  derivedStats: [
    { id: 'stat.derived', label: 'Derived', unit: '%', base: 0, sources: { 'stat.test': 1, 'skill.test': 2 }, percent: 10 },
  ],
  skills: [{ id: 'skill.test', label: 'Test' }],
  ranks: [
    { id: 'rank.low', label: 'Low', minValue: 1, alwaysNews: false },
    { id: 'rank.high', label: 'High', minValue: 9, alwaysNews: true },
  ],
  gifts: [
    {
      id: 'gift.test',
      label: 'Test',
      reveal: { deed: 'deed.crafts', count: 1 },
      effects: [
        { id: 'skill_gain', percent: -100, belowValue: 999 },
        { id: 'modify_ceiling', points: -5 },
        { id: 'on_fatal', cooldownTicks: 1 },
        { id: 'peer_feeling', points: -1 },
      ],
    },
  ],
  perks: [
    {
      id: 'perk.test',
      label: 'Test',
      kind: 'scar',
      unlock: { deed: 'dungeon.test', count: 2 },
      effects: [
        {
          id: 'modify_stat',
          statId: 'stat.derived',
          mode: 'pct',
          value: -5,
          when: { id: 'in_dungeon', dungeonId: 'dungeon.test' },
        },
      ],
    },
  ],
  progression: {
    powerSteps: [100, 100, 200, 200, 300, 300, 400, 400, 500, 500, 600],
    referencePower: 1,
    xpCurve: { base: 1, perPoint: 0, squareDivisor: 1 },
    startStat: { min: 1, max: 1 },
    startSkill: { min: 1, max: 2 },
    talent: { min: 1, max: 999 },
    ceilings: [{ weight: 1, min: 1, max: 999 }],
    giftPercent: 100,
    teacherTraining: { 'skill.test': 1 },
  },
} as const satisfies ContentPack;

const [activity, wait, away] = valid.activities;
const [soup, item] = valid.items;
const [cooking, straining] = valid.recipes;
const { caravan } = valid;
const [need] = valid.needs;
const [trait] = valid.traits;
const [job] = valid.jobs;
const [routine] = valid.routines;
const [dungeon] = valid.dungeons;
const [loot] = dungeon.lootTable;
const [ann, ben] = valid.cast;
const [building] = valid.buildings;
const { levelTable } = building;
const [part] = valid.modules;
const step = (minSkill: number) => ({ minSkill, coinCost: 1, stockCost: [], workTicks: 1 });
const upgrade: NonNullable<BuildingDef['upgrade']> = {
  jobIds: ['job.test'],
  skillId: 'skill.test',
  appeal: { 'trait.test': -5 },
  steps: [step(1), step(2), step(2), step(3)],
};
const play: ModulePlay = {
  skillId: 'skill.test',
  minSkill: 1,
  appeal: {},
  coinCost: 1,
  stockCost: [{ itemId: 'item.turnip', quantity: 1 }],
  workTicks: 1,
  upkeep: 1,
  heat: flat,
  effects: [{ id: 'extra_output', recipeId: 'recipe.soup', itemId: 'item.turnip', quantity: 1, percent: 50 }],
  about: 'Gives some back.',
};
const playable: ModuleDef = { ...part, status: 'active', installedBy: ['job.test'], play };
const withEffect = (effect: PlaceEffect) => ({ modules: [{ ...playable, play: { ...play, effects: [effect] } }] });
const { planned } = valid;
const [tier, largerTier] = valid.tiers;
const [event] = valid.events;
const { village, newcomers, progression } = valid;
const [derived] = valid.derivedStats;
const [lowRank, highRank] = valid.ranks;
const [gift] = valid.gifts;
const [perk] = valid.perks;

describe('content validation', () => {
  it('accepts the shipped content and the pack used below', () => {
    expect(validateContent(content)).toEqual([]);
    expect(validateContent(valid)).toEqual([]);
  });

  it.each<[string, Partial<ContentPack>, string]>([
    ['training in something unknown', { activities: [{ ...activity, training: { 'skill.gone': 1 } }, wait, away] }, 'activity.test: refers to unknown skill.gone'],
    ['training in a derived stat', { jobs: [{ ...job, training: { 'stat.derived': 1 } }] }, 'job.test: refers to unknown stat.derived'],
    ['training that teaches nothing', { dungeons: [{ ...dungeon, training: { 'stat.test': 0 } }] }, 'training of stat.test must be'],
    ['a recipe for an unknown skill', { recipes: [{ ...cooking, skillId: 'skill.gone' }, straining] }, 'recipe.soup: refers to unknown skill.gone'],
    ['a cast member off the scale', { cast: [{ ...ann, skills: { 'skill.test': 1000 } }, ben] }, 'cast.ann: skill.test is above 999'],
    ['a derived stat from a derived stat', { derivedStats: [{ ...derived, sources: { 'stat.derived': 1 } }] }, 'stat.derived: refers to unknown stat.derived'],
    ['ranks that start too high', { ranks: [highRank] }, 'ranks: the first must start at 1'],
    ['ranks in the wrong order', { ranks: [lowRank, highRank, { ...highRank, id: 'rank.odd' }] }, 'rank.odd: does not start above'],
    ['an effect on an unknown stat', { gifts: [{ ...gift, effects: [{ id: 'modify_stat', statId: 'stat.gone', mode: 'flat', value: 1, when: null }] }] }, 'gift.test: refers to unknown stat.gone'],
    ['an effect in an unknown dungeon', { perks: [{ ...perk, effects: [{ id: 'modify_stat', statId: 'stat.test', mode: 'flat', value: 1, when: { id: 'in_dungeon', dungeonId: 'dungeon.gone' } }] }] }, 'perk.test: refers to unknown dungeon.gone'],
    ['a fractional effect of a trait', { traits: [{ ...trait, effects: [{ id: 'peer_feeling', points: 0.5 }] }] }, 'trait.test: points of peer_feeling must be an integer'],
    ['a perk for an unknown deed', { perks: [{ ...perk, unlock: { deed: 'dungeon.gone', count: 1 } }] }, 'perk.test: refers to unknown dungeon.gone'],
    ['a perk for nothing', { perks: [{ ...perk, unlock: { deed: 'deed.crafts', count: 0 } }] }, 'count of deed.crafts must be'],
    ['a power curve that falls', { progression: { ...progression, powerSteps: [...progression.powerSteps].reverse() } }, 'powerSteps must be 11 values'],
    ['no ceilings', { progression: { ...progression, ceilings: [] } }, 'there are no ceilings'],
    ['more gifts than people', { progression: { ...progression, giftPercent: 101 } }, 'giftPercent is above 100'],
    ['a reversed range', { progression: { ...progression, startStat: { min: 2, max: 1 } } }, 'progression startStat: max is below min'],
    ['duplicate IDs', { activities: [activity, activity] }, 'activity.test: duplicate ID'],
    ['malformed IDs', { items: [{ ...item, id: 'item.Bad Id' }] }, '"item.lower_snake_case"'],
    ['an empty label', { items: [{ ...item, label: ' ' }] }, 'item.turnip: label is empty'],
    ['fractions', { activities: [{ ...activity, baseScore: 1.5 }] }, 'baseScore must be an integer'],
    [
      'zero durations',
      { activities: [{ ...activity, minTicks: 0 }] },
      'minTicks must be an integer of at least 1',
    ],
    ['reversed durations', { activities: [{ ...activity, minTicks: 3 }] }, 'maxTicks is below minTicks'],
    [
      'nothing to do alone',
      { activities: [{ ...activity, needsCompany: true }] },
      'at least one activity must be possible alone',
    ],
    [
      'relief of an unknown need',
      { activities: [{ ...activity, relief: { 'need.test': 1, 'need.gone': 1 } }] },
      'activity.test: refers to unknown need.gone',
    ],
    ['a need nothing relieves', { activities: [{ ...activity, relief: {} }] }, 'no activity relieves it'],
    ['a need that never rises', { needs: [{ ...need, risePerTick: 0 }] }, 'risePerTick must be'],
    [
      'scores for an unknown activity',
      { traits: [{ ...trait, activityScores: { 'activity.gone': 1 } }] },
      'trait.test: refers to unknown activity.gone',
    ],
    [
      'fractional scores',
      { jobs: [{ ...job, activityScores: { 'activity.test': 0.5 } }] },
      'job.test: score of activity.test must be an integer',
    ],
    ['a routine without a start', { routines: [{ ...routine, blocks: [] }] }, 'must start at tick 0'],
    [
      'a routine longer than the day',
      { routines: [{ ...routine, blocks: [...routine.blocks, { startTick: 10, activityScores: {} }] }] },
      'block at 10 is out of order or outside the day',
    ],
    ['a harmless dungeon', { dungeons: [{ ...dungeon, dangerRating: 0 }] }, 'dangerRating must be'],
    ['a dungeon off the scale', { dungeons: [{ ...dungeon, dangerRating: 1000 }] }, 'dangerRating is above 999'],
    ['a dungeon without pressure', { dungeons: [{ ...dungeon, maxPressure: 0 }] }, 'maxPressure must be'],
    ['a reversed delve', { dungeons: [{ ...dungeon, minDelveTicks: 3 }] }, 'maxDelveTicks is below minDelveTicks'],
    ['a dungeon without loot', { dungeons: [{ ...dungeon, lootTable: [] }] }, 'the loot table is empty'],
    [
      'loot of an unknown item',
      { dungeons: [{ ...dungeon, lootTable: [{ ...loot, itemId: 'item.gone' }] }] },
      'dungeon.test: refers to unknown item.gone',
    ],
    [
      'reversed amounts of loot',
      { dungeons: [{ ...dungeon, lootTable: [{ ...loot, minQty: 3 }] }] },
      'maxQty of item.turnip is below minQty',
    ],
    [
      'loot that is never drawn',
      { dungeons: [{ ...dungeon, lootTable: [{ ...loot, weight: 0 }] }] },
      'weight of item.turnip must be an integer of at least 1',
    ],
    [
      'a dungeon nobody can volunteer for',
      { activities: [activity, away] },
      'dungeons need exactly one activity with the effect join_party',
    ],
    [
      'two ways to be away',
      { activities: [activity, wait, away, { ...away, id: 'activity.gone' }] },
      'dungeons need exactly one activity with the effect be_away',
    ],
    ['a negative readiness', { jobs: [{ ...job, readiness: -1 }] }, 'readiness must be an integer of at least 0'],
    ['a free item', { items: [soup, { ...item, basePrice: 0 }] }, 'basePrice must be an integer of at least 1'],
    ['an item off the scale', { items: [{ ...soup, tier: 1000 }, item] }, 'item.soup: tier is above 999'],
    ['a fractional target', { items: [soup, { ...item, targetStock: 1.5 }] }, 'targetStock must be an integer'],
    ['a recipe from nothing', { recipes: [{ ...cooking, inputs: [] }] }, 'recipe.soup: has no inputs'],
    [
      'a recipe with an unknown item',
      { recipes: [{ ...cooking, outputs: [{ itemId: 'item.gone', quantity: 1 }] }] },
      'recipe.soup: refers to unknown item.gone',
    ],
    [
      'a recipe with a negative quantity',
      { recipes: [{ ...cooking, inputs: [{ itemId: 'item.turnip', quantity: -2 }] }] },
      'quantity of item.turnip must be an integer of at least 1',
    ],
    [
      'a recipe that uses what it makes',
      { recipes: [{ ...cooking, outputs: [...cooking.inputs] }] },
      'recipe.soup: names an item twice',
    ],
    ['an instant recipe', { recipes: [{ ...cooking, workTicks: 0 }] }, 'workTicks must be'],
    ['a recipe for nobody', { recipes: [{ ...cooking, jobIds: [] }] }, 'no job can do it'],
    ['a recipe for an unknown job', { recipes: [{ ...cooking, jobIds: ['job.gone'] }] }, 'unknown job.gone'],
    ['a recipe beyond its jobs', { recipes: [{ ...cooking, minTier: 6 }] }, 'job.test is not skilled enough'],
    ['a recipe easier than its goods', { recipes: [{ ...cooking, minTier: 4 }] }, 'below the tier of what it makes'],
    [
      'goods that multiply',
      { recipes: [cooking, { ...straining, outputs: [{ itemId: 'item.turnip', quantity: 3 }] }] },
      'gives back more than recipe.soup uses',
    ],
    [
      'recipes without an activity',
      { activities: [activity, wait, away] },
      'recipes need exactly one activity of the kind craft',
    ],
    ['a caravan without coins', { caravan: { ...caravan, reserve: 0 } }, 'caravan: reserve must be'],
    ['a caravan without a margin', { caravan: { ...caravan, buyPercent: 100 } }, 'pay less than the local price'],
    ['a caravan that empties more than the treasury', { caravan: { ...caravan, maxTreasuryPercent: 101 } }, 'above 100'],
    ['a caravan with unknown goods', { caravan: { ...caravan, buys: ['item.gone'] } }, 'caravan: refers to unknown item.gone'],
    ['a craft tier off the scale', { jobs: [{ ...job, craftTier: 1000 }] }, 'craftTier is above 999'],
    ['a fractional zone', { zones: [{ ...valid.zones[0], heat: { landValue: 0.5, noise: 0, hazard: 0 } }] }, 'zone.test: landValue must be'],
    ['a building in an unknown zone', { buildings: [{ ...building, zoneId: 'zone.gone' }] }, 'unknown zone.gone'],
    ['a level table that is too short', { buildings: [{ ...building, levelTable: { ...levelTable, beds: [0, 0, 0, 0] as never } }] }, 'building.test: beds must have a value for each level from 1 to 5'],
    ['heat for too many levels', { buildings: [{ ...building, levelTable: { ...levelTable, heat: [flat, flat, flat, flat, flat, flat] as never } }] }, 'building.test: heat must have a value for each level'],
    ['a fractional bed at a higher level', { buildings: [{ ...building, levelTable: { ...levelTable, beds: [0, 0, 0.5, 0, 0] } }] }, 'beds at level 3 must be an integer'],
    ['fractional heat at a higher level', { buildings: [{ ...building, levelTable: { ...levelTable, heat: [flat, flat, flat, flat, { ...flat, noise: 0.5 }] } }] }, 'building.test: noise must be an integer'],
    ['a negative upkeep', { buildings: [{ ...building, levelTable: { ...levelTable, upkeep: [0, -1, 0, 0, 0] } }] }, 'upkeep at level 2 must be'],
    ['a planned entry with the ID of a playable one', { planned: { ...planned, buildings: [{ ...planned.buildings[0], id: 'building.test' }] } }, 'building.test: duplicate ID'],
    ['two modules with one ID', { modules: [part, part] }, 'module.test: duplicate ID'],
    ['a module that fits nowhere known', { modules: [{ ...part, attachesTo: ['building.gone'] }] }, 'module.test: refers to unknown building.gone'],
    ['a module for an unknown installer', { modules: [{ ...part, installedBy: ['job.gone'] }] }, 'module.test: refers to unknown job.gone'],
    ['a module nobody installs', { modules: [{ ...part, installedBy: [], otherInstallers: [] }] }, 'someone to install it'],
    ['a module that names a place twice', { modules: [{ ...part, attachesTo: ['building.test', 'building.test'] }] }, 'names a place or installer twice'],
    ['a module that is playable before its building', { modules: [{ ...part, attachesTo: ['building.later'] }] }, 'module.test: is deferred exactly if'],
    ['a deferred module for a playable building', { modules: [{ ...part, status: 'deferred' }] }, 'module.test: is deferred exactly if'],
    ['an unknown status', { modules: [{ ...part, status: 'done' as never }] }, 'module.test: unknown status done'],
    ['numbers for a module that is not playable', { modules: [{ ...part, play }] }, 'module.test: needs numbers exactly if it is active'],
    ['a playable module without numbers', { modules: [{ ...part, status: 'active' }] }, 'module.test: needs numbers exactly if it is active'],
    ['a playable module nobody can install', { modules: [{ ...playable, installedBy: ['job.later'] }] }, 'module.test: nobody with a playable job can install it'],
    ['a playable module without a playable place', { modules: [{ ...playable, attachesTo: ['zone.later'] }] }, 'module.test: fits into nothing that is playable'],
    ['a module that does nothing', { modules: [{ ...playable, play: { ...play, effects: [] } }] }, 'module.test: does nothing, or does not say what'],
    ['a free module', { modules: [{ ...playable, play: { ...play, coinCost: 0 } }] }, 'coinCost must be an integer of at least 1'],
    ['a module for an unknown skill', { modules: [{ ...playable, play: { ...play, skillId: 'skill.gone' } }] }, 'unknown skill.gone'],
    ['an appeal to an unknown trait', { modules: [{ ...playable, play: { ...play, appeal: { 'trait.gone': 1 } } }] }, 'unknown trait.gone'],
    ['an upgrade nobody can lead', { buildings: [{ ...building, upgrade: { ...upgrade, jobIds: [] } }] }, 'building.test: an upgrade needs someone in charge and 4 steps'],
    ['an upgrade led by a planned job', { buildings: [{ ...building, upgrade: { ...upgrade, jobIds: ['job.later'] } }] }, 'building.test: refers to unknown job.later'],
    ['a higher level that is easier', { buildings: [{ ...building, upgrade: { ...upgrade, steps: [step(5), step(4), step(6), step(7)] } }] }, 'building.test: level 3 asks for less skill than the one before'],
    ['effects for too few levels', { buildings: [{ ...building, effects: [[]] as never }] }, 'building.test: effects must have a value for each level'],
    ['more relief from an activity that gives none', withEffect({ id: 'extra_relief', activityId: 'activity.test', needId: 'need.gone', points: 1 }), 'activity.test does not relieve need.gone'],
    ['scores for an unknown activity', withEffect({ id: 'activity_scores', scores: { 'activity.gone': 1 } }), 'unknown activity.gone'],
    ['a fractional vigilance', withEffect({ id: 'vigilance', points: 0.5 }), 'points of vigilance must be an integer'],
    ['a chance above 100', withEffect({ id: 'settle_quarrels', feelingPercent: 50, injuryPercent: 101, injuredTicks: 1 }), 'injuryPercent is above 100'],
    ['loot of an unknown item', withEffect({ id: 'extra_loot', itemId: 'item.gone', quantity: 1 }), 'unknown item.gone'],
    ['a drill for an unknown job', withEffect({ id: 'drill', jobIds: ['job.gone'], training: {}, belowValue: 30, unguidedNerve: 0 }), 'unknown job.gone'],
    ['an output for an unknown recipe', withEffect({ id: 'extra_output', recipeId: 'recipe.gone', itemId: 'item.turnip', quantity: 1, percent: 1 }), 'unknown recipe.gone'],
    ['an output as large as the input', withEffect({ id: 'extra_output', recipeId: 'recipe.soup', itemId: 'item.turnip', quantity: 2, percent: 1 }), 'module.test: gives back as much as recipe.soup uses'],
    ['dismantling that gives back more than was used', withEffect({ id: 'extra_output', recipeId: 'recipe.strain_soup', itemId: 'item.turnip', quantity: 1, percent: 1 }), 'module.test: gives back more than recipe.soup uses'],
    ['notes about something unknown', { planned: { ...planned, jobs: [{ ...planned.jobs[0], notes: 'See `building.gone`.' }] } }, 'job.later: refers to unknown building.gone'],
    ['a planned entry without a trade-off', { planned: { ...planned, crafts: [{ ...planned.crafts[0], tradeOff: ' ' }] } }, 'craft.later: tradeOff is empty'],
    ['a planned entry off the scale', { planned: { ...planned, zones: [{ ...planned.zones[0], minRank: 1000 }] } }, 'zone.later: minRank is above 999'],
    ['a free building', { buildings: [{ ...building, coinCost: 0 }] }, 'coinCost must be an integer of at least 1'],
    ['an instant building', { buildings: [{ ...building, workTicks: 0 }] }, 'workTicks must be an integer of at least 1'],
    [
      'a building of unknown goods',
      { buildings: [{ ...building, stockCost: [{ itemId: 'item.gone', quantity: 1 }] }] },
      'building.test: refers to unknown item.gone',
    ],
    ['buildings that nobody can build', { activities: [activity, wait, away] }, 'buildings need exactly one activity'],
    ['no tier for a small village', { tiers: [largerTier] }, 'tiers: the first must fit any settlement'],
    ['tiers in the wrong order', { tiers: [tier, { ...largerTier, maxHazard: 9 }, { ...largerTier, id: 'tier.odd', maxHazard: 10 }] }, 'tier.odd: asks for less'],
    ['a tier out of reach', { tiers: [tier, { ...largerTier, minPopulation: 6 }] }, 'tier.larger: cannot be reached'],
    ['a road across the map', { village: { ...village, roads: [[1, 4]] } }, 'the road from 1 to 4 must lead'],
    ['a river around the edge', { village: { ...village, rivers: [[2, 3]] } }, 'the river from 2 to 3 must lead'],
    ['a building off the map', { village: { ...village, start: [{ plotId: 5, buildingId: 'building.test' }] } }, 'there is no plot 5'],
    ['a newcomer with a name from the cast', { newcomers: { ...newcomers, names: ['Ann'] } }, 'names must be unique'],
    ['newcomers with too many traits', { newcomers: { ...newcomers, maxTraits: 2 } }, 'maxTraits is above'],
    ['an event that never happens', { events: [{ ...event, chance: 0 }] }, 'chance must be an integer of at least 1'],
    ['too many events', { events: [event, { ...event, id: 'event.other' }] }, 'the chances are above 100'],
    ['an event of an unknown tier', { events: [{ ...event, minTierId: 'tier.gone' }] }, 'unknown tier.gone'],
    ['a tax of more than everything', { events: [{ ...event, effect: { id: 'tax_purses', percent: 101 } }] }, 'percent is above 100'],
    [
      'an event in an unknown dungeon',
      { events: [{ ...event, effect: { id: 'raise_pressure', dungeonId: 'dungeon.gone', points: 1 } }] },
      'event.test: refers to unknown dungeon.gone',
    ],
    ['events without an interval', { eventIntervalTicks: 0 }, 'eventIntervalTicks must be'],
    ['a nameless cast member', { cast: [{ ...ann, name: '' }] }, 'cast.ann: name is empty'],
    ['an unknown trait', { cast: [{ ...ann, traits: ['trait.gone'] }] }, 'unknown trait.gone'],
    [
      'a repeated trait',
      { cast: [{ ...ann, traits: ['trait.test', 'trait.test'] }] },
      'has the same trait twice',
    ],
    ['an unknown routine', { cast: [{ ...ann, routineId: 'routine.gone' }] }, 'unknown routine.gone'],
    [
      'an unknown job',
      { cast: [{ ...ann, role: { ...ann.role, jobId: 'job.gone' } }] },
      'unknown job.gone',
    ],
    [
      'skimming as the only thing to do alone',
      { activities: [{ ...activity, effect: { id: 'skim_coins', coins: 1 } }] },
      'at least one activity must be possible alone',
    ],
    [
      'an effect without coins',
      { activities: [{ ...activity, effect: { id: 'mint_coins', coins: 0 } }] },
      'coins of mint_coins must be an integer of at least 1',
    ],
    [
      'hiring without company',
      { activities: [{ ...activity, effect: { id: 'appoint_helper' } }] },
      'needs company exactly if its effect is appoint_helper',
    ],
    ['a negative wage', { jobs: [{ ...job, dailyWage: -1 }] }, 'dailyWage must be an integer of at least 0'],
    ['a job that gives an unknown one', { jobs: [{ ...job, appoints: 'job.gone' }] }, 'unknown job.gone'],
    [
      'a fractional budget',
      { cast: [{ ...ann, role: { ...ann.role, budgetCap: 0.5 } }] },
      'budgetCap must be an integer',
    ],
    ['a patron who comes later', { cast: [ben, ann] }, 'cast.ann must come earlier in the cast'],
    ['a patron without a role', { cast: [{ ...ann, role: null }, ben] }, 'and have a role'],
    [
      'someone who appoints themselves',
      { cast: [{ ...ann, role: { ...ann.role, appointedBy: 'cast.ann' } }] },
      'cast.ann must come earlier in the cast',
    ],
  ])('rejects %s', (_, change, message) => {
    expect(validateContent({ ...valid, ...change }).join('\n')).toContain(message);
  });
});

describe('playable works', () => {
  it('are accepted with an upgrade and a module', () => {
    expect(validateContent({ ...valid, buildings: [{ ...building, upgrade }], modules: [playable] })).toEqual([]);
  });

  it('are five modules, and upgrades for the buildings that gain something from them', () => {
    expect(content.modules.filter(({ status }) => status === 'active').map(({ id }) => id).sort()).toEqual([
      'module.brawl_pit', 'module.cell_bars', 'module.slag_chute', 'module.training_dummies', 'module.watch_lantern',
    ]);
    const raised = content.buildings.filter((entry) => entry.upgrade);
    expect(raised.map(({ id }) => id)).toEqual([
      'building.barracks', 'building.cottage', 'building.dismantle_yard', 'building.farmstead',
      'building.longhouse', 'building.tavern', 'building.watchtower',
    ]);
    // Older ones cost nothing until they are raised, and then get beds or keep more danger away.
    for (const { id, levelTable } of raised.filter(({ effects }) => effects[0].length === 0)) {
      expect(levelTable.upkeep[0], id).toBe(0);
      levelTable.upkeep.slice(1).forEach((coins, index) => {
        expect(coins, id).toBeGreaterThan(levelTable.upkeep[index] ?? 0);
        const beds = (levelTable.beds[index + 1] ?? 0) - (levelTable.beds[index] ?? 0);
        const hazard = (levelTable.heat[index + 1]?.hazard ?? 0) - (levelTable.heat[index]?.hazard ?? 0);
        expect(beds > 0 || hazard < 0, id).toBe(true);
      });
    }
    for (const { about, effects, levelTable } of raised.filter(({ effects }) => effects[0].length > 0)) {
      expect(about).not.toBeNull();
      expect(effects.every((entries) => entries.length > 0)).toBe(true);
      expect(levelTable.upkeep.every((coins, index) => coins > (levelTable.upkeep[index - 1] ?? 0))).toBe(true);
    }
  });
});

describe('the catalogue from List 1', () => {
  const { jobs, zones, buildings, crafts } = content.planned;

  it('has every entry that is not playable yet, and hovercraft only as deferred', () => {
    expect([jobs, zones, buildings, crafts, content.modules].map((list) => list.length)).toEqual([24, 5, 70, 5, 102]);
    const deferred = [...jobs, ...zones, ...buildings, ...crafts].filter(({ status }) => status === 'deferred');
    expect(deferred.map(({ id }) => id).sort()).toEqual([
      'building.beacon_pylon', 'building.courier_roost', 'building.fuel_depot', 'building.hover_dock_ramp',
      'building.hover_hangar', 'building.hover_pad', 'building.hover_yard', 'building.quarantine_pad',
      'building.salvage_crane', 'building.wind_vane_tower', 'craft.escort_hover', 'craft.hauler_hover',
      'craft.rescue_hover', 'craft.skiff_hover', 'craft.survey_hover',
    ]);
  });

  it('leads the herb basin to the bathhouse that exists', () => {
    const basin = content.modules.find(({ id }) => id === 'module.bath_herb_steep');
    expect(basin?.attachesTo).toEqual(['building.hot_springs_bath', 'building.infirmary']);
  });

  it('leaves the playable buildings as they were at level 1', () => {
    // Beds and heat from before there were levels (Batch 9).
    expect(
      content.buildings.map(({ id, levelTable: { beds, heat, upkeep } }) => [id, beds[0], ...Object.values(heat[0]), upkeep[0]]),
    ).toEqual([
      ['building.barracks', 4, 0, 6, -6, 3],
      ['building.cottage', 4, 4, 2, -2, 0],
      ['building.dismantle_yard', 0, -4, 10, 6, 1],
      ['building.farmstead', 2, 4, 2, -4, 0],
      ['building.guild_hall', 0, 8, 8, -6, 0],
      ['building.longhouse', 12, 6, 6, -4, 0],
      ['building.market_square', 0, 12, 12, 0, 0],
      ['building.smithy', 0, 4, 16, 4, 0],
      ['building.tavern', 0, 6, 12, 0, 2],
      ['building.watchtower', 0, 2, 0, -16, 0],
      ['building.well', 0, 8, 2, -2, 0],
    ]);
  });
});
