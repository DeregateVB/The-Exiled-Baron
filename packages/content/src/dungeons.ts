import type { DungeonDef } from './types.ts';

export const dungeons: readonly DungeonDef[] = [
  {
    id: 'dungeon.thornwald_cellar',
    label: 'Thornwald Cellar',
    dangerRating: 20,
    maxPressure: 100,
    // Ten points per day.
    pressureRiseTicks: 240,
    pressureRelief: 25,
    travelTicks: 150,
    minDelveTicks: 250,
    maxDelveTicks: 450,
    lootTable: [
      { itemId: 'item.hide', minQty: 1, maxQty: 3, weight: 3 },
      { itemId: 'item.rough_ore', minQty: 1, maxQty: 2, weight: 2 },
    ],
    training: {
      'skill.blade': 30,
      'skill.scouting': 20,
      'skill.shield': 30,
      'skill.survival': 20,
      'stat.agility': 20,
      'stat.luck': 15,
      'stat.strength': 10,
      'stat.vitality': 10,
    },
  },
];
