import type { ContentPack, Heat, LevelTable } from '@exiled-baron/content';
import { MS_PER_TICK, type Simulation } from '../src/index.ts';

/** Does nothing but stand there. */
export const plain = { effects: [[], [], [], [], []], upgrade: null, about: null } as const;

/** Fixed content, so tuning the real game data never changes the reference hash. */
export const fixtureContent = {
  activities: [
    {
      id: 'activity.gossip',
      label: 'Gossip',
      minTicks: 2,
      maxTicks: 6,
      baseScore: 20,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: { 'need.talk': 900 },
      needsCompany: true,
      allowsCompany: true,
      effect: null,
      training: {},
    },
    {
      id: 'activity.rest',
      label: 'Rest',
      minTicks: 2,
      maxTicks: 9,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: { 'need.sleep': 700 },
      needsCompany: false,
      allowsCompany: false,
      effect: null,
      training: {},
    },
    {
      id: 'activity.toil',
      label: 'Toil',
      minTicks: 3,
      maxTicks: 12,
      baseScore: 20,
      workPriorityScore: 200,
      injuredScore: -100,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'mint_coins', coins: 1 },
      training: {},
    },
    {
      id: 'activity.wander',
      label: 'Wander',
      minTicks: 1,
      maxTicks: 5,
      baseScore: 130,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: true,
      effect: null,
      training: {},
    },
  ],
  items: [{ id: 'item.turnip', label: 'Turnip', basePrice: 4, tier: 1, targetStock: 5 }],
  needs: [
    { id: 'need.sleep', label: 'Sleep', risePerTick: 200 },
    { id: 'need.talk', label: 'Talk', risePerTick: 150 },
  ],
  traits: [
    { id: 'trait.busy', label: 'Busy', activityScores: { 'activity.toil': 90 }, warmth: 0, effects: [] },
    { id: 'trait.warm', label: 'Warm', activityScores: { 'activity.gossip': 60 }, warmth: 3, effects: [] },
  ],
  jobs: [
    {
      id: 'job.chief',
      label: 'Chief',
      activityScores: { 'activity.toil': 40 },
      readiness: 20,
      craftTier: 300,
      dailyWage: 5,
      appoints: 'job.helper',
      training: {},
    },
    {
      id: 'job.helper',
      label: 'Helper',
      activityScores: { 'activity.toil': 30 },
      readiness: 5,
      craftTier: 50,
      dailyWage: 3,
      appoints: 'job.helper',
      training: {},
    },
  ],
  routines: [
    {
      id: 'routine.plain',
      label: 'Plain',
      blocks: [
        { startTick: 0, activityScores: { 'activity.toil': 150 } },
        { startTick: 60, activityScores: { 'activity.rest': 200 } },
      ],
    },
  ],
  dungeons: [],
  recipes: [],
  caravan: {
    // So rare that only tests about it ever see it.
    intervalTicks: 1_000_000,
    goodsPerVisit: 1,
    buys: [],
    sells: [],
    buyPercent: 80,
    sellPercent: 125,
    maxQuantity: 3,
    reserve: 40,
    maxTreasuryPercent: 25,
    training: {},
  },
  // One small plot of land, where nothing happens by itself.
  zones: [],
  buildings: [],
  modules: [],
  planned: { jobs: [], zones: [], buildings: [], crafts: [] },
  tiers: [{ id: 'tier.camp', label: 'Camp', minPopulation: 0, minBuildings: 0, maxHazard: 100, populationLimit: 20 }],
  village: {
    columns: 1,
    rows: 1,
    roads: [],
    rivers: [],
    start: [],
    baseHeat: { landValue: 10, noise: 0, hazard: 10 },
    roadHeat: { landValue: 8, noise: 6, hazard: 0 },
    riverHeat: { landValue: 4, noise: 0, hazard: 4 },
  },
  newcomers: { names: [], traitIds: [], maxTraits: 0, routineIds: [] },
  events: [],
  eventIntervalTicks: 50,
  cast: [
    {
      id: 'cast.ann',
      name: 'Ann',
      traits: ['trait.busy'],
      routineId: 'routine.plain',
      skills: {},
      role: { jobId: 'job.chief', appointedBy: null, mandateScope: 'village', budgetCap: 9, riskTolerance: 1 },
    },
    {
      id: 'cast.ben',
      name: 'Ben',
      traits: ['trait.warm'],
      routineId: 'routine.plain',
      skills: {},
      role: { jobId: 'job.helper', appointedBy: 'cast.ann', mandateScope: 'crew', budgetCap: 7, riskTolerance: 2 },
    },
    {
      id: 'cast.cat',
      name: 'Cat',
      traits: [],
      routineId: 'routine.plain',
      skills: {},
      role: { jobId: 'job.helper', appointedBy: 'cast.ben', mandateScope: 'self', budgetCap: 0, riskTolerance: 0 },
    },
    {
      id: 'cast.dan',
      name: 'Dan',
      traits: ['trait.busy', 'trait.warm'],
      routineId: 'routine.plain',
      skills: {},
      role: null,
    },
  ],
  ticksPerDay: 100,
  // Nothing to learn, so that everyone is worth exactly what their job brings.
  stats: [],
  derivedStats: [],
  skills: [],
  ranks: [{ id: 'rank.only', label: 'Only', minValue: 1, alwaysNews: false }],
  gifts: [],
  perks: [],
  progression: {
    powerSteps: [100, 200, 400, 800, 1600, 3200, 6400, 12_800, 25_600, 51_200, 102_400],
    referencePower: 100,
    xpCurve: { base: 10, perPoint: 0, squareDivisor: 1000 },
    startStat: { min: 1, max: 1 },
    startSkill: { min: 1, max: 1 },
    talent: { min: 1, max: 1 },
    ceilings: [{ weight: 1, min: 50, max: 50 }],
    giftPercent: 0,
    teacherTraining: {},
  },
} as const satisfies ContentPack;

/** The same village, where people may also hire and skim. */
export const officeContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      id: 'activity.hire',
      label: 'Hire',
      minTicks: 2,
      maxTicks: 4,
      baseScore: 200,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: true,
      allowsCompany: false,
      effect: { id: 'appoint_helper' },
      training: {},
    },
    {
      id: 'activity.pilfer',
      label: 'Pilfer',
      minTicks: 2,
      maxTicks: 4,
      baseScore: 200,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'skim_coins', coins: 2 },
      training: {},
    },
  ],
  traits: [
    ...fixtureContent.traits,
    { id: 'trait.grabby', label: 'Grabby', activityScores: { 'activity.pilfer': 500 }, warmth: 0, effects: [] },
  ],
};

/** The same village next to a dungeon. Whoever has `trait.bold` always takes a bounty. */
export const guildContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      id: 'activity.wait',
      label: 'Wait',
      minTicks: 20,
      maxTicks: 30,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: -400,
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
  ],
  items: [...fixtureContent.items, { id: 'item.bone', label: 'Bone', basePrice: 2, tier: 1, targetStock: 5 }],
  traits: [
    ...fixtureContent.traits,
    { id: 'trait.bold', label: 'Bold', activityScores: { 'activity.wait': 5000 }, warmth: 0, effects: [] },
  ],
  dungeons: [
    {
      id: 'dungeon.pit',
      label: 'Pit',
      dangerRating: 20,
      maxPressure: 10,
      pressureRiseTicks: 50,
      pressureRelief: 4,
      travelTicks: 5,
      minDelveTicks: 10,
      maxDelveTicks: 15,
      lootTable: [
        { itemId: 'item.bone', minQty: 1, maxQty: 3, weight: 2 },
        { itemId: 'item.turnip', minQty: 2, maxQty: 2, weight: 1 },
      ],
      training: {},
    },
  ],
};

/** Four people of the cast and four strangers. */
export const options = { seed: 20270101, population: 8, content: fixtureContent as ContentPack };

export function runTicks(simulation: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    simulation.advance(MS_PER_TICK);
  }
}

const recipeActivity = {
  minTicks: 1,
  maxTicks: 1,
  baseScore: 2000,
  workPriorityScore: 0,
  injuredScore: -3000,
  relief: {},
  needsCompany: false,
  allowsCompany: false,
  training: {},
} as const;

/** The same village, where helpers cook whenever they can, and a caravan comes by twice a day. */
export const marketContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      ...recipeActivity,
      id: 'activity.cook',
      label: 'Cook',
      effect: { id: 'run_recipe', kind: 'craft' },
      training: {},
    },
    {
      ...recipeActivity,
      id: 'activity.strain',
      label: 'Strain',
      baseScore: -500,
      effect: { id: 'run_recipe', kind: 'dismantle' },
      training: {},
    },
  ],
  items: [
    { id: 'item.soup', label: 'Soup', basePrice: 20, tier: 40, targetStock: 2 },
    { id: 'item.turnip', label: 'Turnip', basePrice: 4, tier: 1, targetStock: 6 },
  ],
  recipes: [
    {
      id: 'recipe.soup',
      label: 'Cooking soup',
      kind: 'craft',
      inputs: [{ itemId: 'item.turnip', quantity: 3 }],
      outputs: [{ itemId: 'item.soup', quantity: 1 }],
      workTicks: 10,
      jobIds: ['job.helper'],
      minTier: 40,
      skillId: null,
      training: {},
    },
    {
      id: 'recipe.strain_soup',
      label: 'Straining soup',
      kind: 'dismantle',
      inputs: [{ itemId: 'item.soup', quantity: 1 }],
      outputs: [{ itemId: 'item.turnip', quantity: 1 }],
      workTicks: 5,
      jobIds: ['job.chief'],
      minTier: 200,
      skillId: null,
      training: {},
    },
  ],
  caravan: {
    intervalTicks: 50,
    goodsPerVisit: 2,
    buys: ['item.soup', 'item.turnip'],
    sells: ['item.turnip'],
    buyPercent: 80,
    sellPercent: 125,
    maxQuantity: 3,
    reserve: 40,
    maxTreasuryPercent: 25,
    training: {},
  },
};

/**
 * The same village with some land, where everyone builds whenever they can. No events by default.
 * A road leads along the upper row, a river down the eastern edge:
 *   1 2 3
 *   4 5 6
 */
export const districtContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      id: 'activity.raise',
      label: 'Raise',
      minTicks: 5,
      maxTicks: 8,
      baseScore: 2000,
      workPriorityScore: 0,
      injuredScore: -3000,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'build_project' },
      training: {},
    },
  ],
  zones: [
    { id: 'zone.craft', label: 'Craft', heat: { landValue: 2, noise: 6, hazard: 2 } },
    { id: 'zone.home', label: 'Home', heat: { landValue: 4, noise: 2, hazard: -2 } },
  ],
  buildings: [
    {
      id: 'building.hut',
      label: 'Hut',
      zoneId: 'zone.home',
      coinCost: 11,
      stockCost: [{ itemId: 'item.turnip', quantity: 3 }],
      workTicks: 30,
      levelTable: sameAtEveryLevel(4, { landValue: 6, noise: 3, hazard: -5 }),
      ...plain,
    },
    {
      id: 'building.kiln',
      label: 'Kiln',
      zoneId: 'zone.craft',
      coinCost: 20,
      stockCost: [],
      workTicks: 60,
      levelTable: sameAtEveryLevel(0, { landValue: 1, noise: 90, hazard: 9 }),
      ...plain,
    },
  ],
  tiers: [
    { id: 'tier.camp', label: 'Camp', minPopulation: 0, minBuildings: 0, maxHazard: 100, populationLimit: 7 },
    { id: 'tier.hamlet', label: 'Hamlet', minPopulation: 4, minBuildings: 2, maxHazard: 9, populationLimit: 20 },
  ],
  village: {
    ...fixtureContent.village,
    columns: 3,
    rows: 2,
    roads: [[1, 2], [2, 3]],
    rivers: [[3, 6]],
    start: [{ plotId: 2, buildingId: 'building.hut' }],
  },
  newcomers: {
    names: ['Yan', 'Zoe'],
    traitIds: ['trait.busy', 'trait.warm'],
    maxTraits: 2,
    routineIds: ['routine.plain'],
  },
};

/** The same at every level. */
export function sameAtEveryLevel(beds: number, heat: Heat): LevelTable {
  return {
    beds: [beds, beds, beds, beds, beds],
    moduleSlots: [1, 1, 1, 1, 1],
    upkeep: [0, 0, 0, 0, 0],
    heat: [heat, heat, heat, heat, heat],
  };
}
