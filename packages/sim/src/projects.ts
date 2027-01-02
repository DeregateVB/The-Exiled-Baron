import type { ItemId, WorksCost } from '@exiled-baron/content';
import type { Project } from './district.ts';
import type { WorldState } from './world.ts';

/** The costs move from the treasury and the stock to the project. The caller has checked that they are there. */
export function queueProject(
  world: WorldState,
  what: Pick<Project, 'plotId' | 'kind' | 'buildingId' | 'moduleId' | 'replacesId' | 'overseerId'>,
  { coinCost, stockCost, workTicks }: WorksCost,
): void {
  world.treasury -= coinCost;
  const goods: Project['goods'] = {};
  for (const { itemId, quantity } of stockCost) {
    world.stock[itemId] = (world.stock[itemId] ?? 0) - quantity;
    goods[itemId] = quantity;
  }
  world.projects.push({ ...what, coins: coinCost, goods, workDone: 0, workTicks });
}

/**
 * Ends a project early. Coins and goods come back in proportion to the work that is left, rounded
 * down. The rest is spent, so those coins leave the world.
 */
export function cancelProject(world: WorldState, project: Project): void {
  const { coins, goods, workDone, workTicks } = project;
  const unspent = (amount: number): number =>
    Math.floor((amount * (workTicks - workDone)) / workTicks);
  removeProject(world, project);
  world.treasury += unspent(coins);
  world.moneyIssued -= coins - unspent(coins);
  for (const [itemId, quantity] of Object.entries(goods) as [ItemId, number][]) {
    world.stock[itemId] = (world.stock[itemId] ?? 0) + unspent(quantity);
  }
}

/** Gives everything back, whatever has been done. For what the game no longer has. */
export function withdrawProject(world: WorldState, project: Project): void {
  project.workDone = 0;
  cancelProject(world, project);
}

export function removeProject({ projects }: WorldState, project: Project): void {
  projects.splice(projects.indexOf(project), 1);
}
