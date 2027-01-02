import type { ActivityId, BuildingDef } from '@exiled-baron/content';
import { chronicle } from './chronicle.ts';
import type { DistrictReport, Plot, Project } from './district.ts';
import { release } from './guild.ts';
import type { Person, Reason } from './minds.ts';
import { countDeed, statOf, train } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** More would only stand in each other's way. */
export const MAX_BUILDERS = 3;
/** For each person who is building already. */
const CROWDED_POINTS = -60;

/** The costs move from the treasury and the stock to the project. The caller has checked that they are there. */
export function queueProject(world: WorldState, plot: Plot, building: BuildingDef): void {
  const { id: buildingId, coinCost, stockCost, workTicks } = building;
  world.treasury -= coinCost;
  const goods: Project['goods'] = {};
  for (const { itemId, quantity } of stockCost) {
    world.stock[itemId] = (world.stock[itemId] ?? 0) - quantity;
    goods[itemId] = quantity;
  }
  world.projects.push({ plotId: plot.id, buildingId, coins: coinCost, goods, workDone: 0, workTicks });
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
  for (const [itemId, quantity] of Object.entries(goods) as [keyof typeof goods, number][]) {
    world.stock[itemId] = (world.stock[itemId] ?? 0) + unspent(quantity);
  }
}

/** Gives everything back, whatever has been done. For buildings that the game no longer has. */
export function withdrawProject(world: WorldState, project: Project): void {
  project.workDone = 0;
  cancelProject(world, project);
}

function removeProject({ projects }: WorldState, project: Project): void {
  projects.splice(projects.indexOf(project), 1);
}

function isBuilding(content: SimContent, activityId: ActivityId | null): boolean {
  return activityId !== null && content.activityById.get(activityId)?.effect?.id === 'build_project';
}

export function buildersOf({ people }: WorldState, content: SimContent): Person[] {
  return people.filter(({ activityId }) => isBuilding(content, activityId));
}

/** Null if they cannot help now: nothing is being built, or there are enough builders. */
export function weighBuilding(world: WorldState, content: SimContent, person: Person): Reason[] | null {
  const others = buildersOf(world, content).filter((other) => other !== person).length;
  if (world.projects.length === 0 || others >= MAX_BUILDERS) {
    return null;
  }
  return [{ code: 'crowded', contentId: null, personId: null, points: others * CROWDED_POINTS }];
}

/** One tick of work, and now and then another one for those who are faster, so that it adds up to their speed. */
function workOf(content: SimContent, person: Person, tick: number): number {
  const percent = 100 + Math.max(statOf(content, person, 'stat.construction', { tick }), 0);
  return Math.floor(((tick + 1) * percent) / 100) - Math.floor((tick * percent) / 100);
}

/** Every builder adds work to the oldest project. Without one they find something else to do. */
export function runConstruction(
  world: WorldState,
  content: SimContent,
  report: (entry: DistrictReport) => void,
): void {
  const builders = buildersOf(world, content);
  const [project] = world.projects;
  if (project) {
    project.workDone += builders.reduce((sum, person) => sum + workOf(content, person, world.tick), 0);
    if (project.workDone >= project.workTicks) {
      finishProject(world, project, report);
      for (const person of builders) {
        countDeed(world, content, person, 'deed.builds');
      }
    }
  }
  if (world.projects.length === 0) {
    for (const person of builders) {
      const { activityId } = person;
      const training = activityId === null ? undefined : content.activityById.get(activityId)?.training;
      const fellows = builders.filter((other) => other !== person);
      train(world, content, person, training ?? {}, fellows);
    }
    builders.forEach(release);
  }
}

/** Builders and materials from outside were paid, so the coins leave the world. */
function finishProject(
  world: WorldState,
  project: Project,
  report: (entry: DistrictReport) => void,
): void {
  const { plotId, buildingId, coins } = project;
  const plot = world.plots.find(({ id }) => id === plotId);
  if (!plot) {
    throw new Error(`There is no plot ${plotId} to build on`);
  }
  removeProject(world, project);
  world.moneyIssued -= coins;
  plot.buildingId = buildingId;
  chronicle(world, 'building_completed', { contentId: buildingId, value: plotId });
  report({ type: 'built', tick: world.tick, plotId, buildingId });
}
