import type { RecipeDef } from './types.ts';

export const recipes: readonly RecipeDef[] = [
  {
    id: 'recipe.dismantle_blade',
    label: 'Dismantling a blade',
    kind: 'dismantle',
    inputs: [{ itemId: 'item.iron_blade', quantity: 1 }],
    outputs: [{ itemId: 'item.iron_ingot', quantity: 1 }],
    workTicks: 150,
    jobIds: ['job.artisan'],
    minTier: 100,
  },
  {
    id: 'recipe.forge_blade',
    label: 'Forging a blade',
    kind: 'craft',
    inputs: [
      { itemId: 'item.iron_ingot', quantity: 2 },
      { itemId: 'item.leather', quantity: 1 },
    ],
    outputs: [{ itemId: 'item.iron_blade', quantity: 1 }],
    workTicks: 400,
    jobIds: ['job.artisan'],
    minTier: 200,
  },
  {
    id: 'recipe.smelt_ingot',
    label: 'Smelting an ingot',
    kind: 'craft',
    inputs: [{ itemId: 'item.rough_ore', quantity: 2 }],
    outputs: [{ itemId: 'item.iron_ingot', quantity: 1 }],
    workTicks: 250,
    jobIds: ['job.artisan', 'job.farmhand', 'job.foreman'],
    minTier: 50,
  },
  {
    id: 'recipe.tan_leather',
    label: 'Tanning leather',
    kind: 'craft',
    inputs: [{ itemId: 'item.hide', quantity: 2 }],
    outputs: [{ itemId: 'item.leather', quantity: 1 }],
    workTicks: 200,
    jobIds: ['job.artisan', 'job.farmhand', 'job.foreman'],
    minTier: 10,
  },
];
