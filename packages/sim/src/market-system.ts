import type { CaravanDef, ItemDef, ItemId } from '@exiled-baron/content';
import type { EconomyReport } from './crafting.ts';
import {
  type CaravanVisit,
  nextPrice,
  PRICE_CHANGE_TICKS,
  PRICE_SAMPLE_TICKS,
  PRICE_SAMPLES_KEPT,
  priceOf,
} from './market.ts';
import { nextInt, type RngState } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Prices follow the stock, and the caravan comes and goes. */
export function runMarket(
  world: WorldState,
  content: SimContent,
  report: (entry: EconomyReport) => void,
): void {
  if (world.tick > 0 && world.tick % PRICE_CHANGE_TICKS === 0) {
    for (const item of content.items) {
      world.marketPrice[item.id] = nextPrice(item, priceOf(world, item), world.stock[item.id] ?? 0);
    }
  }
  if (world.tick > 0 && world.tick % PRICE_SAMPLE_TICKS === 0) {
    for (const item of content.items) {
      const samples = (world.priceHistory[item.id] ??= []);
      samples.push(priceOf(world, item));
      if (samples.length > PRICE_SAMPLES_KEPT) {
        samples.shift();
      }
    }
  }
  if (world.tick >= world.nextCaravanTick) {
    const visit = receiveCaravan(world, content);
    world.lastCaravanVisit = visit;
    world.nextCaravanTick = world.tick + content.caravan.intervalTicks;
    report({ type: 'caravan', visit });
  }
}

/**
 * The caravan refills its purse far away, so that is the only place where its coins enter or leave
 * the world. All of its trades only move coins between its reserve and the treasury.
 */
function receiveCaravan(world: WorldState, content: SimContent): CaravanVisit {
  const { caravan } = content;
  world.moneyIssued += caravan.reserve - world.caravanReserve;
  world.caravanReserve = caravan.reserve;

  // Decided before it pays anything, so its own coins never raise what it may charge.
  let budget = Math.floor((world.treasury * caravan.maxTreasuryPercent) / 100);
  const bought: Record<ItemId, number> = {};
  const sold: Record<ItemId, number> = {};
  let coinsPaid = 0;
  let coinsEarned = 0;
  for (const item of pickGoods(world.rng.caravan, content)) {
    const stock = world.stock[item.id] ?? 0;
    if (caravan.buys.includes(item.id) && stock > item.targetStock) {
      const price = buyingPrice(world, item, caravan);
      const quantity = Math.min(
        stock - item.targetStock,
        caravan.maxQuantity,
        price > 0 ? Math.floor(world.caravanReserve / price) : 0,
      );
      if (quantity > 0) {
        world.stock[item.id] = stock - quantity;
        world.caravanReserve -= quantity * price;
        world.treasury += quantity * price;
        bought[item.id] = quantity;
        coinsPaid += quantity * price;
      }
    } else if (caravan.sells.includes(item.id)) {
      const price = sellingPrice(world, item, caravan);
      const quantity = Math.min(
        Math.floor(item.targetStock / 2) - stock,
        caravan.maxQuantity,
        Math.floor(budget / price),
      );
      if (quantity > 0) {
        world.stock[item.id] = stock + quantity;
        world.treasury -= quantity * price;
        world.caravanReserve += quantity * price;
        budget -= quantity * price;
        sold[item.id] = quantity;
        coinsEarned += quantity * price;
      }
    }
  }
  return { tick: world.tick, bought, coinsPaid, sold, coinsEarned };
}

/** Never above the base price, so goods from the caravan can never be sold back at a profit. */
function buyingPrice(world: WorldState, item: ItemDef, { buyPercent }: CaravanDef): number {
  return Math.floor((Math.min(priceOf(world, item), item.basePrice) * buyPercent) / 100);
}

/** Never below the base price, for the same reason. */
function sellingPrice(world: WorldState, item: ItemDef, { sellPercent }: CaravanDef): number {
  return Math.ceil((Math.max(priceOf(world, item), item.basePrice) * sellPercent) / 100);
}

/** The goods it is interested in this time, in random order. */
function pickGoods(rng: RngState, { items, caravan }: SimContent): ItemDef[] {
  const candidates = items.filter(
    ({ id }) => caravan.buys.includes(id) || caravan.sells.includes(id),
  );
  const picked: ItemDef[] = [];
  while (picked.length < caravan.goodsPerVisit && candidates.length > 0) {
    picked.push(...candidates.splice(nextInt(rng, 0, candidates.length - 1), 1));
  }
  return picked;
}
