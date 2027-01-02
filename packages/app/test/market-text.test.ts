import { content } from '@exiled-baron/content';
import type { CaravanVisit, EconomyReport } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { PersonSnapshot } from '../src/protocol.ts';
import { createFormatter } from '../src/ui/format.ts';
import { craftsInProgress, recipeLine, sparkline, trendWord } from '../src/ui/market-text.ts';

const format = createFormatter(content, 10, (id) => (id === 3 ? 'Wat' : null));
const visit: CaravanVisit = { tick: 754, bought: {}, coinsPaid: 0, sold: {}, coinsEarned: 0 };

describe('the market on the desk', () => {
  it('draws prices from the lowest to the highest', () => {
    expect(sparkline([10, 12, 17])).toBe('▁▃█');
    expect(sparkline([4, 4])).toBe('▁▁');
    expect(trendWord([5, 6], 7)).toBe('rising');
    expect(trendWord([5, 6], 5)).toBe('falling');
    expect(trendWord([], 5)).toBe('steady');
  });

  it('lists what every recipe takes, gives and who can do it', () => {
    expect(content.recipes.map((recipe) => recipeLine(content, recipe, format))).toEqual([
      '1 Iron blade → 1 Iron ingot (Artisan)',
      '2 Iron ingot and 1 Leather → 1 Iron blade (Artisan)',
      '2 Rough ore → 1 Iron ingot (Artisan, Farmhand, Foreman)',
      '2 Hide → 1 Leather (Artisan, Farmhand, Foreman)',
    ]);
  });

  it('names who is at work', () => {
    const person: PersonSnapshot = {
      id: 3,
      name: 'Wat',
      alive: true,
      injured: false,
      activityId: 'activity.craft',
      recipeId: 'recipe.tan_leather',
      jobId: 'job.farmhand',
    };
    const idle = { ...person, id: 4, activityId: 'activity.idle', recipeId: null } as const;
    expect(craftsInProgress([person, idle], format)).toEqual(['Wat: Tanning leather']);
  });

  it.each<[EconomyReport, string]>([
    [{ type: 'crafted', tick: 754, personId: 3, recipeId: 'recipe.tan_leather' }, 'Wat made 1 Leather'],
    [
      { type: 'crafted', tick: 754, personId: 3, recipeId: 'recipe.dismantle_blade' },
      'Wat took 1 Iron blade apart for 1 Iron ingot',
    ],
    [
      { type: 'craftSkipped', tick: 754, personId: 3, recipeId: 'recipe.forge_blade' },
      'Wat ran out of materials for Forging a blade',
    ],
    [{ type: 'caravan', visit }, 'The caravan came and found nothing to trade'],
    [
      {
        type: 'caravan',
        visit: { ...visit, bought: { 'item.iron_blade': 2 }, coinsPaid: 48, sold: { 'item.hide': 1 }, coinsEarned: 3 },
      },
      'The caravan came and bought 2 Iron blade for 48 coins and sold you 1 Hide for 3 coins',
    ],
  ])('tells %o', (report, text) => {
    expect(format.event({ type: 'economy', report })).toBe(`1:15 ${text}`);
  });
});
