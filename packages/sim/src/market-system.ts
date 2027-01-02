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
import { chronicle } from './chronicle.ts';
import { isAway } from './guild.ts';
import { clamp, type Person } from './minds.ts';
import { countDeed, statOf, train } from './progression.ts';
import { nextInt, type RngState } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** How much better a price the best bargainer gets, in percent of the local price. */
const BARGAINING_PER_PERCENT = 5;
const MAX_BARGAINED_PERCENT = 10;
/** A visit that moves this many coins goes into the chronicle. */
const BIG_TRADE_COINS = 60;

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
  const bargainer = bestBargainer(world, content);
  const caravan = bargainFor(world, content, bargainer);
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
  const traded = coinsPaid + coinsEarned;
  if (traded > 0 && bargainer) {
    train(world, content, bargainer, caravan.training);
    countDeed(world, content, bargainer, 'deed.trades');
  }
  if (traded >= BIG_TRADE_COINS) {
    chronicle(world, 'caravan_big_trade', { personId: bargainer?.id ?? null, value: traded });
  }
  return { tick: world.tick, bought, coinsPaid, sold, coinsEarned };
}

/** Whoever bargains best among those at home. Null if nobody is. */
function bestBargainer(world: WorldState, content: SimContent): Person | null {
  let best: { person: Person; skill: number } | null = null;
  for (const person of world.people) {
    if (person.alive && !isAway(world, person.id)) {
      const skill = statOf(content, person, 'stat.bargaining', { tick: world.tick });
      if (!best || skill > best.skill) {
        best = { person, skill };
      }
    }
  }
  return best?.person ?? null;
}

/** Better terms, but the caravan always pays less than it asks. */
function bargainFor(
  { tick }: WorldState,
  content: SimContent,
  bargainer: Person | null,
): CaravanDef {
  const { caravan } = content;
  const skill = bargainer ? statOf(content, bargainer, 'stat.bargaining', { tick }) : 0;
  const percent = clamp(Math.floor(skill / BARGAINING_PER_PERCENT), 0, MAX_BARGAINED_PERCENT);
  return {
    ...caravan,
    buyPercent: Math.min(caravan.buyPercent + percent, 99),
    sellPercent: Math.max(caravan.sellPercent - percent, 101),
  };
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
