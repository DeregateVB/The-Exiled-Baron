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
  /** The plots that a road or river leads to from here, in ascending ID order. */
  readonly roadTo: readonly number[];
  readonly riverTo: readonly number[];
}

/** A building that was ordered. Its costs have left the treasury and the stock already. */
export interface Project {
  readonly plotId: number;
  readonly buildingId: BuildingId;
  /** Held for the building. They leave the world when it is finished. */
  readonly coins: number;
  readonly goods: Record<ItemId, number>;
  workDone: number;
  /** As it was when the building was ordered. */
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

function touches(a: Plot, b: Plot): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/**
 * How valuable, noisy and dangerous each plot is, from 0 to HEAT_MAX, in the order of the plots.
 * It follows from what is there, so it is worked out when needed and never saved.
 */
export function heatOfPlots({ plots }: Pick<WorldState, 'plots'>, content: SimContent): Heat[] {
  const { baseHeat, roadHeat, riverHeat } = content.village;
  return plots.map((plot) => {
    const buildingHeat = ({ buildingId, level: reached }: Plot): Heat | undefined => {
      const building = buildingId === null ? undefined : content.buildingById.get(buildingId);
      return building && atLevel(building.levelTable.heat, reached);
    };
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
  const standing = world.plots.flatMap(({ buildingId, level }) =>
    buildingId === null ? [] : [{ building: content.buildingById.get(buildingId), level }],
  );
  const hazard = heatOfPlots(world, content).reduce((sum, heat) => sum + heat.hazard, 0);
  return {
    population: world.people.filter(({ alive }) => alive).length,
    beds: standing.reduce(
      (sum, { building, level }) => sum + (building ? atLevel(building.levelTable.beds, level) : 0),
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
}: Pick<WorldState, 'plots' | 'projects'>): string[] {
  const problems: string[] = [];
  const byId = new Map(plots.map((plot) => [plot.id, plot]));
  const places = new Set<string>();
  let previousId = 0;
  for (const plot of plots) {
    const { id, x, y, zoneId, buildingId, level, moduleIds } = plot;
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
    if (buildingId === null && (level !== 1 || moduleIds.length > 0)) {
      problems.push(`plot ${id} has a level or modules but no building`);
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
  for (const { plotId, buildingId, workDone, workTicks } of projects) {
    const plot = byId.get(plotId);
    if (!plot || plot.buildingId !== null || plot.zoneId === null || planned.has(plotId)) {
      problems.push(`${buildingId} is planned on plot ${plotId}, which is not free for it`);
    }
    planned.add(plotId);
    if (workDone >= workTicks) {
      problems.push(`${buildingId} on plot ${plotId} is finished but still a project`);
    }
  }
  return problems;
}
