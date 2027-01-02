import { content as gameContent, type ContentPack, type ItemDef } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { fairPrice, highestPrice, lowestPrice, nextPrice } from '../src/market.ts';
import { PRICE_SAMPLES_KEPT, replay, Simulation } from '../src/index.ts';
import { marketContent, runTicks } from './fixture.ts';

const start = (
  stock: Record<string, number> = {},
  treasury = 0,
  content: ContentPack = marketContent,
  population = 4,
): Simulation => new Simulation({ seed: 5, population, content, treasury, stock });

const coinsHeld = ({ world }: Simulation): number =>
  world.treasury + world.caravanReserve + world.people.reduce((sum, { purse }) => sum + purse, 0);

/** Nobody crafts, so only the caravan moves goods. */
const idle: ContentPack = { ...marketContent, recipes: [] };

describe('crafting', () => {
  it('uses up the materials and adds the goods in the same tick, at the end', () => {
    const simulation = start({ 'item.turnip': 3 });
    runTicks(simulation, 1);
    const cook = simulation.world.people.find(({ recipeId }) => recipeId !== null);
    expect(cook).toMatchObject({ id: 2, activityId: 'activity.cook', recipeId: 'recipe.soup', ticksRemaining: 10 });
    runTicks(simulation, 9);
    expect(simulation.world.stock).toEqual({ 'item.turnip': 3 });
    runTicks(simulation, 1);
    expect(simulation.world.stock).toEqual({ 'item.turnip': 0, 'item.soup': 1 });
    expect(simulation.economyReports).toEqual([
      { type: 'crafted', tick: 10, personId: 2, recipeId: 'recipe.soup' },
    ]);
    expect(cook?.recipeId).toBeNull();
  });

  it('is only open to jobs that may do it, and says what is missing', () => {
    const blocks = (simulation: Simulation, id: number): unknown[] =>
      simulation.craftOptions(id).map(({ blockedBy }) => blockedBy);
    const simulation = start({ 'item.turnip': 3 });
    // The chief, a helper, and someone without a job. In the order soup, strained soup.
    expect(blocks(simulation, 1)).toEqual(['wrong_job', 'no_materials']);
    expect(blocks(simulation, 2)).toEqual([null, 'wrong_job']);
    expect(blocks(simulation, 4)).toEqual(['wrong_job', 'wrong_job']);

    const unskilled: ContentPack = {
      ...marketContent,
      jobs: marketContent.jobs.map((job) => ({ ...job, craftTier: 39 })),
    };
    expect(blocks(start({ 'item.turnip': 3 }, 0, unskilled), 2)).toEqual(['tier_too_low', 'wrong_job']);
  });

  it('does not count on materials that someone else is working with', () => {
    const simulation = start({ 'item.turnip': 5 });
    runTicks(simulation, 1);
    expect(simulation.world.people.map(({ recipeId }) => recipeId)).toEqual([null, 'recipe.soup', null, null]);
    expect(simulation.craftOptions(2)[0]?.blockedBy).toBeNull();
    expect(simulation.craftOptions(3)[0]?.blockedBy).toBe('no_materials');
  });

  it('changes nothing if the materials are gone by the end, and they decide again', () => {
    const simulation = start({ 'item.turnip': 3 });
    runTicks(simulation, 5);
    simulation.world.stock['item.turnip'] = 2;
    runTicks(simulation, 6);
    const cook = simulation.world.people[1];
    expect(simulation.world.stock).toEqual({ 'item.turnip': 2 });
    expect(simulation.economyReports.map(({ type }) => type)).toEqual(['craftSkipped']);
    expect(cook?.memories.at(-1)).toEqual({ tick: 10, code: 'materials_gone', personId: null });
    expect(cook?.activityId).not.toBe('activity.cook');
    expect(cook?.recipeId).toBeNull();
  });

  it('keeps why: what the goods are worth, and what the village lacks or has plenty of', () => {
    const simulation = start({ 'item.turnip': 12 });
    runTicks(simulation, 1);
    // 20 coins of soup from 12 coins of turnips is 66 percent more. Twice the target is in stock.
    expect(simulation.world.people[1]?.reasons).toEqual([
      { code: 'base', contentId: null, personId: null, points: 2000 },
      { code: 'demand', contentId: 'item.soup', personId: null, points: 200 },
      { code: 'supply', contentId: 'item.turnip', personId: null, points: 200 },
    ]);
  });

  it('is unattractive to the injured', () => {
    const simulation = start({ 'item.turnip': 9 });
    for (const person of simulation.world.people) {
      person.injuredTicks = 500;
    }
    runTicks(simulation, 30);
    expect(simulation.economyReports).toEqual([]);
  });

  it('leaves things whole until there are more than anyone wants', () => {
    const quiet: ContentPack = {
      ...gameContent,
      dungeons: [],
      caravan: { ...gameContent.caravan, buys: [], sells: [] },
    };
    const dismantled = (blades: number): number => {
      const simulation = start({ 'item.iron_blade': blades }, 0, quiet, 10);
      simulation.enqueue({
        type: 'appoint',
        personId: 10,
        jobId: 'job.artisan',
        mandateScope: 'self',
        budgetCap: 0,
        riskTolerance: 1,
      });
      runTicks(simulation, 4800);
      const count = simulation.economyReports.filter(({ type }) => type === 'crafted').length;
      expect(simulation.world.stock['item.iron_blade']).toBe(blades - count);
      expect(simulation.world.stock['item.iron_ingot'] ?? 0).toBe(count);
      return count;
    };
    expect(dismantled(2)).toBe(0);
    expect(dismantled(10)).toBeGreaterThan(0);
  });
});

describe('prices', () => {
  const item: ItemDef = { id: 'item.x', label: 'X', basePrice: 20, tier: 1, targetStock: 10 };

  it('follow the stock between a floor and a ceiling', () => {
    expect([0, 5, 10, 20, 30, 1000].map((stock) => fairPrice(item, stock))).toEqual([40, 26, 20, 13, 10, 10]);
    expect(fairPrice(item, Number.MAX_SAFE_INTEGER)).toBe(lowestPrice(item));
    expect(highestPrice(item)).toBe(40);
    expect(lowestPrice({ ...item, basePrice: 1 })).toBe(1);
  });

  it('move in small steps and then stay', () => {
    expect(nextPrice(item, 20, 0)).toBe(22);
    expect(nextPrice(item, 39, 0)).toBe(40);
    expect(nextPrice(item, 40, 0)).toBe(40);
    expect(nextPrice(item, 20, 30)).toBe(18);
    expect(nextPrice({ ...item, basePrice: 1 }, 1, 999)).toBe(1);
    // Left over from content that had other limits.
    expect(nextPrice(item, 500, 0)).toBe(40);
  });

  it('change every 120 ticks, and only so many samples are kept', () => {
    const simulation = start({}, 0, idle, 0);
    runTicks(simulation, 120);
    expect(simulation.world.marketPrice).toEqual({ 'item.soup': 20, 'item.turnip': 4 });
    runTicks(simulation, 1);
    expect(simulation.world.marketPrice).toEqual({ 'item.soup': 22, 'item.turnip': 5 });
    runTicks(simulation, 1200 * (PRICE_SAMPLES_KEPT + 3));
    for (const samples of Object.values(simulation.world.priceHistory)) {
      expect(samples).toHaveLength(PRICE_SAMPLES_KEPT);
    }
    expect(simulation.world.priceHistory['item.soup']?.at(-1)).toBe(40);
  });
});

describe('the caravan', () => {
  it('brings its own coins once, buys what is above the target, and comes back on time', () => {
    const simulation = start({ 'item.soup': 4, 'item.turnip': 7 }, 10, idle, 0);
    runTicks(simulation, 50);
    expect(simulation.world).toMatchObject({ caravanReserve: 0, moneyIssued: 10, lastCaravanVisit: null });
    runTicks(simulation, 1);
    // 16 coins for a soup and 3 for a turnip: 80 percent of the base prices, rounded down.
    const visit = {
      tick: 50,
      bought: { 'item.soup': 2, 'item.turnip': 1 },
      coinsPaid: 35,
      sold: {},
      coinsEarned: 0,
    };
    expect(simulation.world).toMatchObject({
      stock: { 'item.soup': 2, 'item.turnip': 6 },
      treasury: 45,
      caravanReserve: 5,
      moneyIssued: 50,
      nextCaravanTick: 100,
      lastCaravanVisit: visit,
    });
    expect(simulation.economyReports).toEqual([{ type: 'caravan', visit }]);
    runTicks(simulation, 50);
    // It refilled its purse, and that is the only thing that changed the coins in the world.
    expect(simulation.world).toMatchObject({ caravanReserve: 40, moneyIssued: 85, treasury: 45 });
    expect(coinsHeld(simulation)).toBe(85);
  });

  it('sells scarce goods for at most a quarter of the treasury, and then takes coins out of the world', () => {
    const simulation = start({}, 47, idle, 0);
    runTicks(simulation, 51);
    // 11 coins is what it may cost, and a turnip costs 5.
    expect(simulation.world).toMatchObject({
      stock: { 'item.turnip': 2 },
      treasury: 37,
      caravanReserve: 50,
      moneyIssued: 87,
      lastCaravanVisit: { bought: {}, coinsPaid: 0, sold: { 'item.turnip': 2 }, coinsEarned: 10 },
    });
    simulation.world.stock['item.turnip'] = 6;
    runTicks(simulation, 50);
    expect(simulation.world).toMatchObject({ treasury: 37, caravanReserve: 40, moneyIssued: 77 });
    expect(coinsHeld(simulation)).toBe(77);
  });

  it('never spends more than it has or takes coins from an empty treasury', () => {
    const rich = start({ 'item.soup': 500 }, 0, idle, 0);
    runTicks(rich, 51);
    expect(rich.world.lastCaravanVisit).toMatchObject({ bought: { 'item.soup': 2 }, coinsPaid: 32 });
    const poor = start({}, 0, idle, 0);
    runTicks(poor, 51);
    expect(poor.world.lastCaravanVisit).toMatchObject({ bought: {}, sold: {} });
    expect(poor.world.treasury).toBe(0);
  });

  it('pays less than it asks even when prices lag behind, so trading back and forth never pays', () => {
    const simulation = start({ 'item.turnip': 0 }, 400, idle, 0);
    simulation.world.marketPrice['item.turnip'] = 2;
    runTicks(simulation, 51);
    // Not the 3 coins that 125 percent of the price would be.
    expect(simulation.world.lastCaravanVisit).toMatchObject({ sold: { 'item.turnip': 3 }, coinsEarned: 15 });
    simulation.world.stock['item.turnip'] = 9;
    simulation.world.marketPrice['item.turnip'] = 8;
    runTicks(simulation, 50);
    expect(simulation.world.lastCaravanVisit).toMatchObject({ bought: { 'item.turnip': 3 }, coinsPaid: 9 });
  });

  it('draws what it is interested in from a stream of its own', () => {
    const choosy: ContentPack = { ...idle, caravan: { ...idle.caravan, goodsPerVisit: 1 } };
    const simulation = start({ 'item.soup': 50, 'item.turnip': 50 }, 0, choosy, 0);
    // The events roll at fixed times as well, also without a caravan.
    const { caravan, events, ...others } = structuredClone(simulation.world.rng);
    runTicks(simulation, 1001);
    const { caravan: after, events: eventsAfter, ...othersAfter } = simulation.world.rng;
    expect(eventsAfter).not.toEqual(events);
    expect(after).not.toEqual(caravan);
    expect(othersAfter).toEqual(others);
    const visits = simulation.economyReports.flatMap((entry) => (entry.type === 'caravan' ? [entry.visit] : []));
    expect(visits).toHaveLength(20);
    const goods = visits.map(({ bought }) => Object.keys(bought).join());
    expect(new Set(goods)).toEqual(new Set(['item.soup', 'item.turnip']));
  });
});

describe('determinism and saves', () => {
  const busy = { 'item.soup': 3, 'item.turnip': 60 };

  it('ends in the same world whatever the order of entries in content, also when replayed', () => {
    const run = start(busy, 50);
    runTicks(run, 600);
    const shuffled: ContentPack = {
      ...marketContent,
      activities: marketContent.activities.toReversed(),
      items: marketContent.items.toReversed(),
      recipes: marketContent.recipes.toReversed(),
      caravan: { ...marketContent.caravan, buys: marketContent.caravan.buys.toReversed() },
    };
    const other = start(busy, 50, shuffled);
    runTicks(other, 600);
    expect(run.economyReports.some(({ type }) => type === 'crafted')).toBe(true);
    expect(other.hash()).toBe(run.hash());
    const source = { seed: 5, population: 4, content: marketContent, treasury: 50, stock: busy };
    expect(replay(source, run.commandLog, 600).hash()).toBe(run.hash());
  });

  it('continues a save in the middle of a piece of work and between two visits', () => {
    const original = start(busy, 50);
    runTicks(original, 75);
    expect(original.world.people.some(({ recipeId }) => recipeId !== null)).toBe(true);
    expect(original.world.lastCaravanVisit).not.toBeNull();
    const loaded = new Simulation({ save: original.exportSave(), content: marketContent });
    expect(loaded.hash()).toBe(original.hash());
    loaded.resume();
    runTicks(original, 200);
    runTicks(loaded, 200);
    expect(loaded.hash()).toBe(original.hash());
  });

  it('drops a recipe that is gone without using anything up, and forgets prices of items that are gone', () => {
    const original = start(busy, 50);
    runTicks(original, 75);
    const cooks = original.world.people.filter(({ recipeId }) => recipeId === 'recipe.soup');
    expect(cooks.length).toBeGreaterThan(0);
    const save = original.exportSave();

    const loaded = new Simulation({ save, content: idle });
    expect(loaded.repairs).toEqual(
      original.world.people.flatMap(({ id, recipeId }) =>
        recipeId === null ? [] : [{ type: 'recipeRemoved', personId: id, recipeId }],
      ),
    );
    expect(loaded.world.stock).toEqual(original.world.stock);
    loaded.resume();
    runTicks(loaded, 100);
    expect(() => loaded.exportSave()).not.toThrow();

    const empty = new Simulation({ save, content: { ...idle, items: [], caravan: { ...idle.caravan, buys: [], sells: [] } } });
    expect(empty.world).toMatchObject({ stock: {}, marketPrice: {}, priceHistory: {} });
    expect(empty.world.lastCaravanVisit).toMatchObject({ bought: {}, sold: {} });
  });
});
