import type { BuildingDef, NewcomersDef, TierDef, VillageDef, ZoneDef } from './types.ts';

export const zones: readonly ZoneDef[] = [
  { id: 'zone.farm', label: 'Farm', heat: { landValue: 2, noise: 0, hazard: -2 } },
  { id: 'zone.housing', label: 'Housing', heat: { landValue: 4, noise: 2, hazard: -2 } },
  { id: 'zone.market', label: 'Market', heat: { landValue: 6, noise: 6, hazard: 0 } },
  { id: 'zone.outskirt', label: 'Outskirt', heat: { landValue: -2, noise: 0, hazard: 2 } },
  { id: 'zone.workshop', label: 'Workshop', heat: { landValue: 2, noise: 6, hazard: 2 } },
];

/**
 * Level 1 is what a finished building is. Nothing raises a level or collects the upkeep yet, and the
 * numbers from level 2 on are first guesses.
 */
export const buildings: readonly BuildingDef[] = [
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
