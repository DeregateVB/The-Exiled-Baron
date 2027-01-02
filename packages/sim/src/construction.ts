import type { ActivityId, ItemId, ModuleId } from '@exiled-baron/content';
import { chronicle } from './chronicle.ts';
import type { DistrictReport, Plot, Project } from './district.ts';
import { release } from './guild.ts';
import type { Person, Reason } from './minds.ts';
import { countDeed, statOf, train } from './progression.ts';
import { removeProject } from './projects.ts';
import { salvageOf } from './works.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** More would only stand in each other's way. */
export const MAX_BUILDERS = 3;
/** For each person who is building already. */
const CROWDED_POINTS = -60;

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
      finishProject(world, content, project, report);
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
  content: SimContent,
  project: Project,
  report: (entry: DistrictReport) => void,
): void {
  const { tick } = world;
  const { plotId, kind, buildingId, moduleId, replacesId, coins } = project;
  const plot = world.plots.find(({ id }) => id === plotId);
  if (!plot) {
    throw new Error(`There is no plot ${plotId} to build on`);
  }
  removeProject(world, project);
  world.moneyIssued -= coins;
  if (kind === 'build') {
    plot.buildingId = buildingId;
    chronicle(world, 'building_completed', { contentId: buildingId, value: plotId });
    report({ type: 'built', tick, plotId, buildingId });
  } else if (moduleId === null) {
    plot.level += 1;
    chronicle(world, 'building_upgraded', { contentId: buildingId, value: plot.level });
    report({ type: 'upgraded', tick, plotId, buildingId, level: plot.level });
  } else if (kind === 'remove') {
    const salvage = takeOut(world, content, plot, moduleId);
    report({ type: 'removed', tick, plotId, buildingId, moduleId, salvage });
  } else {
    const salvage = replacesId === null ? {} : takeOut(world, content, plot, replacesId);
    plot.moduleIds = [...plot.moduleIds, moduleId].sort();
    chronicle(world, 'module_installed', { contentId: moduleId, value: plotId });
    report({ type: 'installed', tick, plotId, buildingId, moduleId, replacedId: replacesId, salvage });
  }
}

/** Takes a module out of a building, and puts what can be used again into the stock. */
function takeOut(world: WorldState, content: SimContent, plot: Plot, moduleId: ModuleId): Record<ItemId, number> {
  const salvage = salvageOf(content, moduleId);
  plot.moduleIds = plot.moduleIds.filter((id) => id !== moduleId);
  for (const [itemId, quantity] of Object.entries(salvage) as [ItemId, number][]) {
    world.stock[itemId] = (world.stock[itemId] ?? 0) + quantity;
  }
  chronicle(world, 'module_removed', { contentId: moduleId, value: plot.id });
  return salvage;
}
