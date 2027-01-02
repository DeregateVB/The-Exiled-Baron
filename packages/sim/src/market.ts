import type { ItemDef, ItemId } from '@exiled-baron/content';
import { clamp } from './minds.ts';
import type { WorldState } from './world.ts';

/** Two samples per day, so this covers the last 12 days. */
export const PRICE_SAMPLES_KEPT = 24;
/** Ticks between two small price changes. */
export const PRICE_CHANGE_TICKS = 120;
/** Ticks between two samples. */
export const PRICE_SAMPLE_TICKS = 1200;
/** Prices move by this share of the base price at a time, but by at least 1 coin. */
const STEP_DIVISOR = 10;
/** An item nobody has costs this many times its base price. */
const SCARCE_FACTOR = 2;
const MIN_PRICE_DIVISOR = 2;

/** What the caravan did on one visit. */
export interface CaravanVisit {
  readonly tick: number;
  /** Units the caravan took from the village stock, and what the treasury got for them. */
  readonly bought: Record<ItemId, number>;
  readonly coinsPaid: number;
  /** Units it left in the village, and what the treasury paid for them. */
  readonly sold: Record<ItemId, number>;
  readonly coinsEarned: number;
}

export function lowestPrice({ basePrice }: ItemDef): number {
  return Math.ceil(basePrice / MIN_PRICE_DIVISOR);
}

export function highestPrice({ basePrice }: ItemDef): number {
  return basePrice * SCARCE_FACTOR;
}

/** An item that content got after the world started has no price yet. */
export function priceOf({ marketPrice }: WorldState, { id, basePrice }: ItemDef): number {
  return marketPrice[id] ?? basePrice;
}

/** What the item should cost with this much in stock: its base price at exactly the target. */
export function fairPrice(item: ItemDef, stock: number): number {
  const { basePrice, targetStock } = item;
  // Anything above this much costs the lowest price anyway, and the product stays small.
  const counted = Math.min(stock, targetStock * 1000);
  const price = Math.floor((SCARCE_FACTOR * basePrice * targetStock) / (targetStock + counted));
  return clamp(price, lowestPrice(item), highestPrice(item));
}

/** One small step towards the fair price. */
export function nextPrice(item: ItemDef, price: number, stock: number): number {
  const step = Math.max(1, Math.floor(item.basePrice / STEP_DIVISOR));
  const next = price + clamp(fairPrice(item, stock) - price, -step, step);
  return clamp(next, lowestPrice(item), highestPrice(item));
}
