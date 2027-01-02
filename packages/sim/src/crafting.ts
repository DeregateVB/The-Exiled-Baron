import type { ItemId, ItemQuantity, RecipeDef, RecipeId } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import { effectsWith, placeEffects } from './building-effects.ts';
import { type CaravanVisit, priceOf } from './market.ts';
import { clamp, type Person, type Reason, remember } from './minds.ts';
import { countDeed, statOf, train } from './progression.ts';
import { nextInt } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Points per percent that the goods are worth more, or less, than what goes into them. */
const POINTS_PER_MARGIN_PERCENT = 3;
const MAX_MARGIN_POINTS = 300;
/** For making goods of which nothing is in stock. At the target it is 0, and beyond that negative. Using them up is the reverse. */
const STOCK_POINTS = 200;

/** How many points of skill make work one percent faster. */
const SKILL_PER_PERCENT = 5;

/** News for the host. Not part of the world, so neither saved nor hashed. */
export type EconomyReport =
  | {
      /** `craftSkipped` means that materials were gone by the end, so nothing was used up. */
      readonly type: 'crafted' | 'craftSkipped';
      readonly tick: number;
      readonly personId: number;
      readonly recipeId: RecipeId;
    }
  | { readonly type: 'caravan'; readonly visit: CaravanVisit };

/** Permanent codes for why someone cannot do a recipe. */
export type CraftBlock = 'wrong_job' | 'tier_too_low' | 'no_materials';

export interface CraftOption {
  readonly recipeId: RecipeId;
  /** Null if they could start now. */
  readonly blockedBy: CraftBlock | null;
}

/** What keeps someone from starting a recipe now. Null if nothing does. */
export function craftBlock(
  world: WorldState,
  content: SimContent,
  person: Person,
  { inputs, jobIds, minTier, skillId }: RecipeDef,
): CraftBlock | null {
  const jobId = appointmentOf(world.appointments, person.id)?.jobId;
  const job = jobId === undefined ? undefined : content.jobById.get(jobId);
  if (!job || !jobIds.includes(job.id)) {
    return 'wrong_job';
  }
  if (job.craftTier + skillFor(world, content, person, skillId) < minTier) {
    return 'tier_too_low';
  }
  return inputs.every(
    ({ itemId, quantity }) => unclaimed(world, content, person, itemId) >= quantity,
  )
    ? null
    : 'no_materials';
}

function skillFor(
  { tick }: WorldState,
  content: SimContent,
  person: Person,
  skillId: RecipeDef['skillId'],
): number {
  return skillId === null ? 0 : statOf(content, person, skillId, { tick });
}

/** Skill and craft quality save time, never goods. */
export function craftTicks(
  world: WorldState,
  content: SimContent,
  person: Person,
  { workTicks, skillId }: RecipeDef,
): number {
  const quality = statOf(content, person, 'stat.craft_quality', { tick: world.tick });
  const skill = skillFor(world, content, person, skillId);
  const percent = 100 + Math.max(quality, 0) + Math.floor(skill / SKILL_PER_PERCENT);
  return Math.max(Math.ceil((workTicks * 100) / percent), 1);
}

/** Units in stock that nobody else is working with, so two people rarely count on the same ones. */
function unclaimed(
  { people, stock }: WorldState,
  content: SimContent,
  person: Person,
  itemId: ItemId,
): number {
  let left = stock[itemId] ?? 0;
  for (const other of people) {
    if (other !== person && other.recipeId !== null) {
      const inputs = content.recipeById.get(other.recipeId)?.inputs ?? [];
      left -= inputs.find((input) => input.itemId === itemId)?.quantity ?? 0;
    }
  }
  return left;
}

/** What speaks for or against a recipe, apart from what counts for every activity. */
export function weighRecipe(
  world: WorldState,
  content: SimContent,
  { id, inputs, outputs }: RecipeDef,
): Reason[] {
  const worth = (goods: readonly ItemQuantity[]): number =>
    goods.reduce((sum, { itemId, quantity }) => {
      const item = content.itemById.get(itemId);
      return sum + (item ? priceOf(world, item) * quantity : 0);
    }, 0);
  const cost = Math.max(worth(inputs), 1);
  const marginPercent = Math.trunc(((worth(outputs) - cost) * 100) / cost);
  const reasons: Reason[] = [
    {
      code: 'margin',
      contentId: id,
      personId: null,
      points: clamp(marginPercent * POINTS_PER_MARGIN_PERCENT, -MAX_MARGIN_POINTS, MAX_MARGIN_POINTS),
    },
  ];
  const weighStock = (code: 'demand' | 'supply', itemId: ItemId): void => {
    const target = content.itemById.get(itemId)?.targetStock ?? 1;
    // Twice the target counts as much as nothing at all.
    const missing = Math.max(target - (world.stock[itemId] ?? 0), -target);
    const lack = Math.trunc((STOCK_POINTS * missing) / target);
    const points = code === 'demand' ? lack : 0 - lack;
    reasons.push({ code, contentId: itemId, personId: null, points });
  };
  for (const { itemId } of outputs) {
    weighStock('demand', itemId);
  }
  for (const { itemId } of inputs) {
    weighStock('supply', itemId);
  }
  return reasons;
}

/** Swaps materials for goods in one step. If anything is missing by now, nothing changes hands. */
export function finishRecipe(
  world: WorldState,
  content: SimContent,
  person: Person,
  fellows: readonly Person[],
  report: (entry: EconomyReport) => void,
): void {
  const recipe = person.recipeId === null ? undefined : content.recipeById.get(person.recipeId);
  person.recipeId = null;
  if (!recipe) {
    return;
  }
  const { tick, stock } = world;
  const news = { tick, personId: person.id, recipeId: recipe.id };
  if (recipe.inputs.some(({ itemId, quantity }) => (stock[itemId] ?? 0) < quantity)) {
    remember(person, { tick, code: 'materials_gone', personId: null });
    report({ type: 'craftSkipped', ...news });
    return;
  }
  for (const { itemId, quantity } of recipe.inputs) {
    stock[itemId] = (stock[itemId] ?? 0) - quantity;
  }
  for (const { itemId, quantity } of recipe.outputs) {
    stock[itemId] = (stock[itemId] ?? 0) + quantity;
  }
  for (const { recipeId, itemId, quantity, percent } of effectsWith(placeEffects(world, content), 'extra_output')) {
    if (recipeId === recipe.id && (percent >= 100 || nextInt(world.rng.buildings, 1, 100) <= percent)) {
      stock[itemId] = (stock[itemId] ?? 0) + quantity;
    }
  }
  train(world, content, person, recipe.training, fellows);
  countDeed(world, content, person, 'deed.crafts');
  countDeed(world, content, person, 'deed.trades');
  report({ type: 'crafted', ...news });
}
