import { describe, expect, it } from 'vitest';
import { type ContentPack, content, validateContent } from '../src/index.ts';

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
    },
  ],
  items: [
    { id: 'item.soup', label: 'Soup', basePrice: 9, tier: 5, targetStock: 1 },
    { id: 'item.turnip', label: 'Turnip', basePrice: 2, tier: 1, targetStock: 3 },
  ],
  needs: [{ id: 'need.test', label: 'Test', risePerTick: 1 }],
  traits: [{ id: 'trait.test', label: 'Test', activityScores: { 'activity.test': -5 }, warmth: -1 }],
  jobs: [{ id: 'job.test', label: 'Test', activityScores: {}, readiness: 1, craftTier: 5, dailyWage: 1, appoints: 'job.test' }],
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
      beds: 0,
      heat: { landValue: 0, noise: 0, hazard: 0 },
    },
  ],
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
const [tier, largerTier] = valid.tiers;
const [event] = valid.events;
const { village, newcomers } = valid;

describe('content validation', () => {
  it('accepts the shipped content and the pack used below', () => {
    expect(validateContent(content)).toEqual([]);
    expect(validateContent(valid)).toEqual([]);
  });

  it.each<[string, Partial<ContentPack>, string]>([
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
