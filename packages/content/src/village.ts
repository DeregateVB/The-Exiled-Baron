import type { BuildingDef, NewcomersDef, PerLevel, PlaceEffect, TierDef, VillageDef, ZoneDef } from './types.ts';

export const zones: readonly ZoneDef[] = [
  { id: 'zone.farm', label: 'Farm', heat: { landValue: 2, noise: 0, hazard: -2 } },
  { id: 'zone.housing', label: 'Housing', heat: { landValue: 4, noise: 2, hazard: -2 } },
  { id: 'zone.market', label: 'Market', heat: { landValue: 6, noise: 6, hazard: 0 } },
  { id: 'zone.outskirt', label: 'Outskirt', heat: { landValue: -2, noise: 0, hazard: 2 } },
  { id: 'zone.workshop', label: 'Workshop', heat: { landValue: 2, noise: 6, hazard: 2 } },
];

const NO_EFFECTS: PerLevel<readonly PlaceEffect[]> = [[], [], [], [], []];

/** The tavern brings people together, for better and for worse. */
const tavernEffects = (relief: number, muster: number, quarrels: number): readonly PlaceEffect[] => [
  { id: 'extra_relief', activityId: 'activity.chat', needId: 'need.company', points: relief },
  { id: 'activity_scores', scores: { 'activity.muster': muster } },
  { id: 'quarrel_chance', percent: quarrels },
  { id: 'vigilance', points: -1 },
];
const yardEffects = (hides: number, dismantling: number): readonly PlaceEffect[] => [
  { id: 'extra_output', recipeId: 'recipe.dismantle_blade', itemId: 'item.leather', quantity: 1, percent: 100 },
  { id: 'extra_loot', itemId: 'item.hide', quantity: hides },
  { id: 'activity_scores', scores: { 'activity.dismantle': dismantling } },
];
const barracksEffects = (vigilance: number, quarrels: number): readonly PlaceEffect[] => [
  { id: 'vigilance', points: vigilance },
  { id: 'quarrel_chance', percent: quarrels },
];

/**
 * Level 1 is what a finished building is. The numbers from level 2 on, and all of the barracks, the
 * dismantle yard and the tavern, are first guesses.
 */
export const buildings: readonly BuildingDef[] = [
  {
    id: 'building.barracks',
    label: 'Guard Barracks',
    zoneId: 'zone.outskirt',
    coinCost: 70,
    stockCost: [{ itemId: 'item.leather', quantity: 3 }],
    workTicks: 1500,
    levelTable: {
      beds: [4, 5, 6, 7, 8],
      moduleSlots: [1, 2, 2, 3, 3],
      upkeep: [3, 4, 6, 8, 11],
      heat: [
        { landValue: 0, noise: 6, hazard: -6 },
        { landValue: 0, noise: 7, hazard: -8 },
        { landValue: 0, noise: 8, hazard: -10 },
        { landValue: 0, noise: 10, hazard: -12 },
        { landValue: 0, noise: 12, hazard: -14 },
      ],
    },
    effects: [
      barracksEffects(1, 3),
      barracksEffects(1, 3),
      barracksEffects(2, 4),
      barracksEffects(2, 4),
      barracksEffects(2, 5),
    ],
    upgrade: {
      jobIds: ['job.guard_captain'],
      skillId: 'skill.shield',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 30, coinCost: 50, stockCost: [{ itemId: 'item.leather', quantity: 2 }], workTicks: 900 },
        { minSkill: 35, coinCost: 85, stockCost: [{ itemId: 'item.leather', quantity: 3 }], workTicks: 1200 },
        { minSkill: 80, coinCost: 130, stockCost: [{ itemId: 'item.leather', quantity: 4 }], workTicks: 1500 },
        { minSkill: 150, coinCost: 190, stockCost: [{ itemId: 'item.leather', quantity: 5 }], workTicks: 1800 },
      ],
    },
    about: 'Beds, and poachers take less. Crowded bunks lead to more quarrels, and no building costs more upkeep.',
  },
  {
    id: 'building.cottage',
    label: 'Cottage',
    zoneId: 'zone.housing',
    coinCost: 30,
    stockCost: [],
    workTicks: 600,
    levelTable: {
      beds: [4, 5, 6, 7, 8],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 1, 2, 4, 6],
      heat: [
        { landValue: 4, noise: 2, hazard: -2 },
        { landValue: 5, noise: 2, hazard: -2 },
        { landValue: 6, noise: 3, hazard: -3 },
        { landValue: 7, noise: 3, hazard: -3 },
        { landValue: 8, noise: 4, hazard: -4 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: {
      jobIds: ['job.foreman'],
      skillId: 'skill.carpentry',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 20, coinCost: 22, stockCost: [], workTicks: 400 },
        { minSkill: 25, coinCost: 38, stockCost: [], workTicks: 500 },
        { minSkill: 80, coinCost: 60, stockCost: [], workTicks: 650 },
        { minSkill: 150, coinCost: 87, stockCost: [], workTicks: 800 },
      ],
    },
    about: null,
  },
  {
    id: 'building.dismantle_yard',
    label: 'Dismantle Yard',
    zoneId: 'zone.workshop',
    coinCost: 45,
    stockCost: [{ itemId: 'item.iron_ingot', quantity: 1 }],
    workTicks: 900,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [1, 2, 2, 3, 3],
      upkeep: [1, 2, 3, 5, 7],
      heat: [
        { landValue: -4, noise: 10, hazard: 6 },
        { landValue: -4, noise: 12, hazard: 7 },
        { landValue: -5, noise: 14, hazard: 8 },
        { landValue: -5, noise: 16, hazard: 9 },
        { landValue: -6, noise: 18, hazard: 10 },
      ],
    },
    effects: [
      yardEffects(1, 100),
      yardEffects(1, 150),
      yardEffects(2, 150),
      yardEffects(2, 200),
      yardEffects(3, 200),
    ],
    upgrade: {
      jobIds: ['job.foreman'],
      skillId: 'skill.carpentry',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 20, coinCost: 35, stockCost: [{ itemId: 'item.iron_ingot', quantity: 1 }], workTicks: 700 },
        { minSkill: 25, coinCost: 60, stockCost: [{ itemId: 'item.iron_ingot', quantity: 2 }], workTicks: 900 },
        { minSkill: 80, coinCost: 95, stockCost: [{ itemId: 'item.iron_ingot', quantity: 3 }], workTicks: 1200 },
        { minSkill: 150, coinCost: 140, stockCost: [{ itemId: 'item.iron_ingot', quantity: 4 }], workTicks: 1500 },
      ],
    },
    about: 'Blades that are taken apart also give their leather back, and parties that win bring more hide. It makes the area more dangerous and less valuable.',
  },
  {
    id: 'building.farmstead',
    label: 'Farmstead',
    zoneId: 'zone.farm',
    coinCost: 25,
    stockCost: [],
    workTicks: 600,
    levelTable: {
      beds: [2, 3, 4, 5, 6],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 1, 2, 4, 6],
      heat: [
        { landValue: 4, noise: 2, hazard: -4 },
        { landValue: 5, noise: 2, hazard: -5 },
        { landValue: 6, noise: 3, hazard: -6 },
        { landValue: 7, noise: 3, hazard: -7 },
        { landValue: 8, noise: 4, hazard: -8 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: {
      jobIds: ['job.foreman'],
      skillId: 'skill.carpentry',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 20, coinCost: 18, stockCost: [], workTicks: 400 },
        { minSkill: 25, coinCost: 32, stockCost: [], workTicks: 500 },
        { minSkill: 80, coinCost: 50, stockCost: [], workTicks: 650 },
        { minSkill: 150, coinCost: 73, stockCost: [], workTicks: 800 },
      ],
    },
    about: null,
  },
  {
    id: 'building.guild_hall',
    label: 'Guild hall',
    zoneId: 'zone.workshop',
    coinCost: 60,
    stockCost: [{ itemId: 'item.leather', quantity: 2 }],
    workTicks: 1200,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 2, 4, 7, 10],
      heat: [
        { landValue: 8, noise: 8, hazard: -6 },
        { landValue: 10, noise: 10, hazard: -7 },
        { landValue: 12, noise: 12, hazard: -9 },
        { landValue: 14, noise: 14, hazard: -10 },
        { landValue: 16, noise: 16, hazard: -12 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: null,
    about: null,
  },
  {
    id: 'building.longhouse',
    label: 'Longhouse',
    zoneId: 'zone.housing',
    coinCost: 90,
    stockCost: [{ itemId: 'item.leather', quantity: 4 }],
    workTicks: 1800,
    levelTable: {
      beds: [12, 14, 16, 18, 20],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 2, 4, 7, 10],
      heat: [
        { landValue: 6, noise: 6, hazard: -4 },
        { landValue: 7, noise: 7, hazard: -5 },
        { landValue: 9, noise: 9, hazard: -6 },
        { landValue: 10, noise: 10, hazard: -7 },
        { landValue: 12, noise: 12, hazard: -8 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: {
      jobIds: ['job.foreman'],
      skillId: 'skill.carpentry',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 20, coinCost: 65, stockCost: [{ itemId: 'item.leather', quantity: 2 }], workTicks: 1200 },
        { minSkill: 25, coinCost: 115, stockCost: [{ itemId: 'item.leather', quantity: 4 }], workTicks: 1500 },
        { minSkill: 80, coinCost: 180, stockCost: [{ itemId: 'item.leather', quantity: 6 }], workTicks: 1950 },
        { minSkill: 150, coinCost: 262, stockCost: [{ itemId: 'item.leather', quantity: 8 }], workTicks: 2400 },
      ],
    },
    about: null,
  },
  {
    id: 'building.market_square',
    label: 'Market square',
    zoneId: 'zone.market',
    coinCost: 50,
    stockCost: [],
    workTicks: 900,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 2, 4, 7, 10],
      heat: [
        { landValue: 12, noise: 12, hazard: 0 },
        { landValue: 15, noise: 15, hazard: 0 },
        { landValue: 18, noise: 18, hazard: 0 },
        { landValue: 21, noise: 21, hazard: 0 },
        { landValue: 24, noise: 24, hazard: 0 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: null,
    about: null,
  },
  {
    id: 'building.smithy',
    label: 'Smithy',
    zoneId: 'zone.workshop',
    coinCost: 40,
    stockCost: [{ itemId: 'item.iron_ingot', quantity: 2 }],
    workTicks: 900,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 2, 4, 7, 10],
      heat: [
        { landValue: 4, noise: 16, hazard: 4 },
        { landValue: 5, noise: 20, hazard: 5 },
        { landValue: 6, noise: 24, hazard: 6 },
        { landValue: 7, noise: 28, hazard: 7 },
        { landValue: 8, noise: 32, hazard: 8 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: null,
    about: null,
  },
  {
    id: 'building.tavern',
    label: "Wayfarer's Tavern",
    zoneId: 'zone.market',
    coinCost: 55,
    stockCost: [{ itemId: 'item.leather', quantity: 2 }],
    workTicks: 1200,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [1, 2, 2, 3, 3],
      upkeep: [2, 3, 4, 6, 8],
      heat: [
        { landValue: 6, noise: 12, hazard: 0 },
        { landValue: 7, noise: 14, hazard: 0 },
        { landValue: 8, noise: 16, hazard: 1 },
        { landValue: 9, noise: 18, hazard: 1 },
        { landValue: 10, noise: 20, hazard: 2 },
      ],
    },
    effects: [
      tavernEffects(40, 60, 5),
      tavernEffects(55, 75, 6),
      tavernEffects(70, 90, 7),
      tavernEffects(85, 105, 8),
      tavernEffects(100, 120, 9),
    ],
    upgrade: {
      jobIds: ['job.steward'],
      skillId: 'skill.stewardship',
      appeal: { 'trait.gruff': -20, 'trait.lazy': -60, 'trait.sociable': 30 },
      steps: [
        { minSkill: 30, coinCost: 40, stockCost: [{ itemId: 'item.leather', quantity: 1 }], workTicks: 800 },
        { minSkill: 45, coinCost: 70, stockCost: [{ itemId: 'item.leather', quantity: 2 }], workTicks: 1000 },
        { minSkill: 80, coinCost: 110, stockCost: [{ itemId: 'item.leather', quantity: 3 }], workTicks: 1300 },
        { minSkill: 150, coinCost: 160, stockCost: [{ itemId: 'item.leather', quantity: 4 }], workTicks: 1600 },
      ],
    },
    about: 'Company does people more good, and bounties find more volunteers. There are more quarrels, and poachers take more.',
  },
  {
    id: 'building.watchtower',
    label: 'Watchtower',
    zoneId: 'zone.outskirt',
    coinCost: 35,
    stockCost: [{ itemId: 'item.leather', quantity: 1 }],
    workTicks: 900,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 1, 2, 4, 6],
      heat: [
        { landValue: 2, noise: 0, hazard: -16 },
        { landValue: 2, noise: 0, hazard: -20 },
        { landValue: 3, noise: 0, hazard: -24 },
        { landValue: 3, noise: 0, hazard: -28 },
        { landValue: 4, noise: 0, hazard: -32 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: {
      jobIds: ['job.guard_captain'],
      skillId: 'skill.shield',
      appeal: { 'trait.hardworking': 20, 'trait.lazy': -60 },
      steps: [
        { minSkill: 30, coinCost: 25, stockCost: [{ itemId: 'item.leather', quantity: 1 }], workTicks: 600 },
        { minSkill: 35, coinCost: 45, stockCost: [{ itemId: 'item.leather', quantity: 1 }], workTicks: 750 },
        { minSkill: 80, coinCost: 70, stockCost: [{ itemId: 'item.leather', quantity: 2 }], workTicks: 975 },
        { minSkill: 150, coinCost: 102, stockCost: [{ itemId: 'item.leather', quantity: 2 }], workTicks: 1200 },
      ],
    },
    about: null,
  },
  {
    id: 'building.well',
    label: 'Well',
    zoneId: 'zone.housing',
    coinCost: 15,
    stockCost: [],
    workTicks: 300,
    levelTable: {
      beds: [0, 0, 0, 0, 0],
      moduleSlots: [2, 3, 4, 5, 6],
      upkeep: [0, 1, 2, 4, 6],
      heat: [
        { landValue: 8, noise: 2, hazard: -2 },
        { landValue: 10, noise: 2, hazard: -2 },
        { landValue: 12, noise: 3, hazard: -3 },
        { landValue: 14, noise: 3, hazard: -3 },
        { landValue: 16, noise: 4, hazard: -4 },
      ],
    },
    effects: NO_EFFECTS,
    upgrade: null,
    about: null,
  },
];

/** From the smallest to the largest. The first asks for nothing, so there is always one that fits. */
export const tiers: readonly TierDef[] = [
  { id: 'tier.hamlet', label: 'Hamlet', minPopulation: 0, minBuildings: 0, maxHazard: 100, populationLimit: 14 },
  { id: 'tier.village', label: 'Village', minPopulation: 12, minBuildings: 4, maxHazard: 9, populationLimit: 20 },
  { id: 'tier.town', label: 'Town', minPopulation: 18, minBuildings: 8, maxHazard: 7, populationLimit: 26 },
  { id: 'tier.march', label: 'March', minPopulation: 24, minBuildings: 13, maxHazard: 5, populationLimit: 30 },
];

/**
 * Plots are numbered row by row from the top left, starting at 1. Only new worlds read this layout:
 * a running one keeps its own. The migration to save version 6 holds a copy for older saves.
 */
export const village: VillageDef = {
  columns: 5,
  rows: 4,
  // From west to east, with a branch to the south.
  roads: [
    [6, 7],
    [7, 8],
    [8, 9],
    [9, 10],
    [8, 13],
    [13, 18],
  ],
  // Along the eastern edge, under a bridge at plot 10.
  rivers: [
    [5, 10],
    [10, 15],
    [15, 20],
  ],
  start: [{ plotId: 8, buildingId: 'building.longhouse' }],
  baseHeat: { landValue: 10, noise: 0, hazard: 10 },
  roadHeat: { landValue: 8, noise: 6, hazard: 0 },
  riverHeat: { landValue: 4, noise: 0, hazard: 4 },
};

export const newcomers: NewcomersDef = {
  // Once all are taken, those of archived people are used again.
  names: [
    'Adela', 'Alric', 'Anselm', 'Bertram', 'Brida', 'Cuno', 'Dietmar', 'Edda', 'Ekkehard', 'Emma',
    'Falk', 'Frieda', 'Gerda', 'Giselher', 'Gudrun', 'Hanno', 'Hedwig', 'Heilwig', 'Hilda', 'Ingram',
    'Irmgard', 'Isolde', 'Jorg', 'Jutta', 'Konrad', 'Kunigunde', 'Lambert', 'Leofric', 'Lina', 'Ludolf',
    'Mathilda', 'Meinhard', 'Notker', 'Oda', 'Ortwin', 'Otto', 'Reinhild', 'Roswitha', 'Rudiger', 'Sieglinde',
    'Sigbert', 'Swanhild', 'Theoderic', 'Thora', 'Ulrich', 'Uta', 'Volker', 'Walburga', 'Wendel', 'Wolfram',
  ],
  traitIds: [
    'trait.bitter_mentor',
    'trait.greedy',
    'trait.gruff',
    'trait.hardworking',
    'trait.hearty_eater',
    'trait.lazy',
    'trait.overconfident',
    'trait.sociable',
  ],
  maxTraits: 2,
  routineIds: ['routine.night_watch', 'routine.village_day'],
};
