import type {
  BuildingId,
  Heat,
  ItemId,
  ModuleId,
  PerLevel,
  PlotLink,
  TierId,
  VillageDef,
  ZoneId,
} from '@exiled-baron/content';
import { clamp } from './minds.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Land value, noise and hazard of a plot run from 0 to this. */
export const HEAT_MAX = 100;
/** Buildings have a level from 1 to this. */
export const MAX_BUILDING_LEVEL = 5;

/** Of a building. From WORN on it works one level lower, and at WEAR_MAX it is a ruin that does nothing. */
export const WEAR_MAX = 100;
export const WORN = 50;

/** A piece of land. Plots never come or go, and the layout belongs to the world, not to content. */
export interface Plot {
  /** Numeric runtime ID, counted row by row from the top left. */
  readonly id: number;
  /** Column and row, from 0. */
  readonly x: number;
  readonly y: number;
  zoneId: ZoneId | null;
  /** What stands there. Null while it is empty, also while something is being built. */
  buildingId: BuildingId | null;
  /** Of the building, from 1 to MAX_BUILDING_LEVEL. Always 1 while there is none. */
  level: number;
  /** Installed in the building, in ascending ID order, each at most once. */
  moduleIds: ModuleId[];
  /** From 0 to WEAR_MAX. Always 0 while there is no building. */
  wear: number;
  /** The plots that a road or river leads to from here, in ascending ID order. */
  readonly roadTo: readonly number[];
  readonly riverTo: readonly number[];
}

/** A new building, its next level, something to put into it, or something to take out of it. */
export const PROJECT_KINDS = ['build', 'upgrade', 'module', 'remove'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** Works that were ordered. Their costs have left the treasury and the stock already. */
export interface Project {
  readonly plotId: number;
  readonly kind: ProjectKind;
  /** What is being built, or what the works are on. */
  readonly buildingId: BuildingId;
  /** What is put in or taken out. Null for the kinds `build` and `upgrade`. */
  readonly moduleId: ModuleId | null;
  /** What a new module takes the place of. It stays until the works are finished. Null if it takes a free slot. */
  readonly replacesId: ModuleId | null;
  /** Who is in charge. Null for a new building, which is the player's own affair. */
  readonly overseerId: number | null;
  /** Held for the works. They leave the world when these are finished. */
  readonly coins: number;
  readonly goods: Record<ItemId, number>;
  workDone: number;
  /** As it was when the works were ordered. */
  readonly workTicks: number;
}

/** News for the host. Not part of the world, so neither saved nor hashed. */
export type DistrictReport =
  | {
      readonly type: 'built';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
    }
  | {
      readonly type: 'upgraded';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
      /** The new one. */
      readonly level: number;
    }
  | {
      readonly type: 'installed';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
      readonly moduleId: ModuleId;
      /** What had to make room, or null. */
      readonly replacedId: ModuleId | null;
      /** Goods that came back from it. */
      readonly salvage: Readonly<Record<ItemId, number>>;
    }
  | {
      readonly type: 'removed';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
      readonly moduleId: ModuleId;
      readonly salvage: Readonly<Record<ItemId, number>>;
    }
  /** The person in charge died or lost their job. What was not spent came back. */
  | {
      readonly type: 'worksStopped';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
      readonly personId: number;
    }
  /** There were not enough coins for a building's upkeep. */
  | {
      readonly type: 'unpaid';
      readonly tick: number;
      readonly plotId: number;
      readonly buildingId: BuildingId;
      /** What it has come to. */
      readonly wear: number;
    }
  | {
      readonly type: 'tierChanged';
      readonly tick: number;
      readonly from: TierId;
      readonly to: TierId;
    };

export interface VillageStats {
  /** People alive. */
  readonly population: number;
  readonly beds: number;
  /** Finished ones. */
  readonly buildings: number;
  /** Over all plots, rounded down. */
  readonly averageHazard: number;
}

/** The plots of a new world. */
export function layOutPlots(
  { columns, rows, roads, rivers, start }: VillageDef,
  zoneOf: (id: BuildingId) => ZoneId | null,
): Plot[] {
  return Array.from({ length: columns * rows }, (_, index) => {
    const id = index + 1;
    const buildingId = start.find(({ plotId }) => plotId === id)?.buildingId ?? null;
    return {
      id,
      x: index % columns,
      y: Math.floor(index / columns),
      zoneId: buildingId === null ? null : zoneOf(buildingId),
      buildingId,
      level: 1,
      moduleIds: [],
      wear: 0,
      roadTo: linkedTo(id, roads),
      riverTo: linkedTo(id, rivers),
    };
  });
}

function linkedTo(id: number, links: readonly PlotLink[]): number[] {
  return links
    .flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))
    .sort((a, b) => a - b);
}

/** The value for the level of a building. */
export function atLevel<T>(table: PerLevel<T>, level: number): T {
  return table[level - 1] ?? table[0];
}

/** The level a building works at. 0 for a ruin. */
export function workingLevel({ level, wear }: Pick<Plot, 'level' | 'wear'>): number {
  if (wear >= WEAR_MAX) {
    return 0;
  }
  return wear >= WORN ? Math.max(level - 1, 1) : level;
}

function touches(a: Plot, b: Plot): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/**
 * How valuable, noisy and dangerous each plot is, from 0 to HEAT_MAX, in the order of the plots.
 * It follows from what is there, so it is worked out when needed and never saved.
 */
export function heatOfPlots({ plots }: Pick<WorldState, 'plots'>, content: SimContent): Heat[] {
  const { baseHeat, roadHeat, riverHeat } = content.village;
  const buildingHeat = (plot: Plot): Heat | undefined => {
    const building = plot.buildingId === null ? undefined : content.buildingById.get(plot.buildingId);
    const level = workingLevel(plot);
    if (!building || level === 0) {
      return undefined;
    }
    const heats = [
      atLevel(building.levelTable.heat, level),
      ...plot.moduleIds.flatMap((id) => content.moduleById.get(id)?.play?.heat ?? []),
    ];
    const sum = (field: keyof Heat): number => heats.reduce((total, heat) => total + heat[field], 0);
    return { landValue: sum('landValue'), noise: sum('noise'), hazard: sum('hazard') };
  };
  return plots.map((plot) => {
    const here = [
      baseHeat,
      plot.roadTo.length > 0 ? roadHeat : undefined,
      plot.riverTo.length > 0 ? riverHeat : undefined,
      plot.zoneId === null ? undefined : content.zoneById.get(plot.zoneId)?.heat,
      buildingHeat(plot),
    ];
    const nearby = plots.filter((other) => touches(plot, other)).map(buildingHeat);
    const level = (field: keyof Heat): number => {
      const own = here.reduce((sum, heat) => sum + (heat?.[field] ?? 0), 0);
      const around = nearby.reduce((sum, heat) => sum + Math.trunc((heat?.[field] ?? 0) / 2), 0);
      return clamp(own + around, 0, HEAT_MAX);
    };
    return { landValue: level('landValue'), noise: level('noise'), hazard: level('hazard') };
  });
}

export function villageStats(world: Readonly<WorldState>, content: SimContent): VillageStats {
  const standing = world.plots.flatMap((plot) =>
    plot.buildingId === null
      ? []
      : [{ building: content.buildingById.get(plot.buildingId), level: workingLevel(plot) }],
  );
  const hazard = heatOfPlots(world, content).reduce((sum, heat) => sum + heat.hazard, 0);
  return {
    population: world.people.filter(({ alive }) => alive).length,
    beds: standing.reduce(
      (sum, { building, level }) => sum + (building && level > 0 ? atLevel(building.levelTable.beds, level) : 0),
      0,
    ),
    buildings: standing.length,
    averageHazard: Math.floor(hazard / Math.max(world.plots.length, 1)),
  };
}

/** Coins held for buildings that are not finished. */
export function coinsInProjects({ projects }: Pick<WorldState, 'projects'>): number {
  return projects.reduce((sum, { coins }) => sum + coins, 0);
}

/** Lists every broken rule about the land and what is being built on it. */
export function findDistrictProblems({
  plots,
  projects,
  appointments,
}: Pick<WorldState, 'plots' | 'projects' | 'appointments'>): string[] {
  const problems: string[] = [];
  const byId = new Map(plots.map((plot) => [plot.id, plot]));
  const places = new Set<string>();
  let previousId = 0;
  for (const plot of plots) {
    const { id, x, y, zoneId, buildingId, level, moduleIds, wear } = plot;
    if (id <= previousId || places.has(`${x},${y}`)) {
      problems.push(`plot ${id} is out of order or in the place of another`);
    }
    previousId = id;
    places.add(`${x},${y}`);
    if (buildingId !== null && zoneId === null) {
      problems.push(`plot ${id} has ${buildingId} but no zone`);
    }
    if (level < 1 || level > MAX_BUILDING_LEVEL) {
      problems.push(`plot ${id} has a building of level ${level}`);
    }
    if (wear < 0 || wear > WEAR_MAX) {
      problems.push(`plot ${id} has a building with wear ${wear}`);
    }
    if (buildingId === null && (level !== 1 || moduleIds.length > 0 || wear !== 0)) {
      problems.push(`plot ${id} has a level, modules or wear but no building`);
    }
    if (moduleIds.some((moduleId, index) => index > 0 && moduleId <= (moduleIds[index - 1] ?? ''))) {
      problems.push(`plot ${id} lists its modules out of order or twice`);
    }
    for (const field of ['roadTo', 'riverTo'] as const) {
      plot[field].forEach((otherId, index) => {
        const other = byId.get(otherId);
        if (!other || !touches(plot, other) || !other[field].includes(id)) {
          problems.push(`plot ${id} has a broken link to plot ${otherId}`);
        }
        if (index > 0 && otherId <= (plot[field][index - 1] ?? 0)) {
          problems.push(`plot ${id} lists its links out of order or twice`);
        }
      });
    }
  }
  const planned = new Set<number>();
  for (const { plotId, kind, buildingId, moduleId, replacesId, overseerId, workDone, workTicks } of projects) {
    const plot = byId.get(plotId);
    const expected = kind === 'build' ? null : buildingId;
    if (!plot || plot.buildingId !== expected || plot.zoneId === null || planned.has(plotId)) {
      problems.push(`${buildingId} is planned on plot ${plotId}, which is not free for it`);
    }
    planned.add(plotId);
    const takesModule = kind === 'module' || kind === 'remove';
    if (
      takesModule !== (moduleId !== null) ||
      (kind === 'build') !== (overseerId === null) ||
      (replacesId !== null && kind !== 'module')
    ) {
      problems.push(`the works on plot ${plotId} are not what a ${kind} needs`);
    }
    if (overseerId !== null && !appointments.some(({ personId }) => personId === overseerId)) {
      problems.push(`person ${overseerId} is in charge on plot ${plotId} but has no job`);
    }
    if (kind === 'upgrade' && plot?.level === MAX_BUILDING_LEVEL) {
      problems.push(`plot ${plotId} is raised above the highest level`);
    }
    if (kind === 'module' && moduleId !== null && plot?.moduleIds.includes(moduleId)) {
      problems.push(`plot ${plotId} gets ${moduleId} a second time`);
    }
    const leavingId = kind === 'remove' ? moduleId : replacesId;
    if (leavingId !== null && !plot?.moduleIds.includes(leavingId)) {
      problems.push(`plot ${plotId} loses ${leavingId}, which is not there`);
    }
    if (workDone >= workTicks) {
      problems.push(`${buildingId} on plot ${plotId} is finished but still a project`);
    }
  }
  return problems;
}
