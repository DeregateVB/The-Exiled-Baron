import type { EventDef } from './types.ts';

/** Twice per day. */
export const eventIntervalTicks = 1200;

/** At most one happens per interval. Together the chances must not exceed 100. */
export const events: readonly EventDef[] = [
  {
    id: 'event.monster_omen',
    label: 'Monster omen',
    chance: 8,
    chancePerHazard: 0,
    minTierId: null,
    effect: { id: 'raise_pressure', dungeonId: 'dungeon.thornwald_cellar', points: 15 },
  },
  {
    id: 'event.newcomer',
    label: 'Newcomer',
    chance: 35,
    chancePerHazard: 0,
    minTierId: null,
    effect: { id: 'welcome_newcomer' },
  },
  {
    id: 'event.poaching',
    label: 'Poaching',
    chance: 4,
    // Poachers like a village that nobody watches over.
    chancePerHazard: 1,
    minTierId: null,
    effect: { id: 'lose_stock', itemIds: ['item.hide', 'item.leather'], maxQuantity: 3 },
  },
  {
    id: 'event.road_toll',
    label: 'Road toll',
    chance: 15,
    chancePerHazard: 0,
    minTierId: 'tier.village',
    effect: { id: 'mint_toll', coins: 5, landValuePerCoin: 20 },
  },
  {
    id: 'event.tax_day',
    label: 'Tax day',
    chance: 15,
    chancePerHazard: 0,
    minTierId: null,
    effect: { id: 'tax_purses', percent: 25 },
  },
];
