import type { ContentPack, ItemDef, RecipeDef } from '@exiled-baron/content';
import type { CaravanVisit } from '@exiled-baron/sim';
import type { PersonSnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins, listNames } from './words.ts';

const BARS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'] as const;

/** One bar per price, from the lowest to the highest of them. Flat if they never changed. */
export function sparkline(prices: readonly number[]): string {
  const low = Math.min(...prices);
  const range = Math.max(...prices) - low;
  return prices
    .map((price) => BARS[range === 0 ? 0 : Math.round(((price - low) * (BARS.length - 1)) / range)])
    .join('');
}

/** Compares the price now with the last sample. */
export function trendWord(samples: readonly number[], price: number): string {
  const last = samples.at(-1) ?? price;
  return price > last ? 'rising' : price < last ? 'falling' : 'steady';
}

/** "2 Hide → 1 Leather (Artisan or Farmhand)". */
export function recipeLine({ jobs }: ContentPack, recipe: RecipeDef, format: Formatter): string {
  const goods = (entries: RecipeDef['inputs']): string =>
    format.goods(Object.fromEntries(entries.map(({ itemId, quantity }) => [itemId, quantity])));
  const allowed = jobs.filter(({ id }) => recipe.jobIds.includes(id)).map(({ label }) => label);
  return `${goods(recipe.inputs)} → ${goods(recipe.outputs)} (${allowed.join(', ')})`;
}

/** Who is at work on which recipe. */
export function craftsInProgress(people: readonly PersonSnapshot[], format: Formatter): string[] {
  return people.flatMap(({ id, recipeId }) =>
    recipeId === null ? [] : [`${format.person(id)}: ${format.recipe(recipeId)}`],
  );
}

/** What the caravan traded, without saying when. */
export function caravanDeals(visit: CaravanVisit, format: Formatter): string {
  const bought = format.goods(visit.bought);
  const sold = format.goods(visit.sold);
  const deals = [
    ...(bought ? [`bought ${bought} for ${coins(visit.coinsPaid)}`] : []),
    ...(sold ? [`sold you ${sold} for ${coins(visit.coinsEarned)}`] : []),
  ];
  return deals.length > 0 ? listNames(deals) : 'found nothing to trade';
}

export function itemTitle({ label, targetStock }: ItemDef): string {
  return `${label}: the village would like to have ${targetStock}`;
}
