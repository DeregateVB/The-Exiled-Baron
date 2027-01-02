import type { CaravanDef } from './types.ts';

export const caravan: CaravanDef = {
  // Once per day.
  intervalTicks: 2400,
  goodsPerVisit: 3,
  buys: ['item.hide', 'item.iron_blade', 'item.iron_ingot', 'item.leather', 'item.rough_ore'],
  // Only materials: nobody in the village has a use for finished goods yet.
  sells: ['item.hide', 'item.rough_ore'],
  buyPercent: 80,
  sellPercent: 125,
  maxQuantity: 5,
  reserve: 120,
  maxTreasuryPercent: 25,
  training: { 'skill.appraising': 40 },
};
