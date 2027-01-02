import type { ItemDef } from './types.ts';

/** Grain is a placeholder that nothing uses yet. Expeditions bring home hide and rough ore. */
export const items: readonly ItemDef[] = [
  { id: 'item.grain', label: 'Grain', basePrice: 1, tier: 1, targetStock: 20 },
  { id: 'item.hide', label: 'Hide', basePrice: 2, tier: 1, targetStock: 8 },
  { id: 'item.iron_blade', label: 'Iron blade', basePrice: 30, tier: 200, targetStock: 2 },
  { id: 'item.iron_ingot', label: 'Iron ingot', basePrice: 8, tier: 50, targetStock: 6 },
  { id: 'item.leather', label: 'Leather', basePrice: 6, tier: 10, targetStock: 6 },
  { id: 'item.rough_ore', label: 'Rough ore', basePrice: 3, tier: 1, targetStock: 8 },
];
