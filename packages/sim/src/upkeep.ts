import { chronicle } from './chronicle.ts';
import { atLevel, type DistrictReport, type Plot, WEAR_MAX } from './district.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** A day without upkeep. Four of them in a row ruin a building. */
const UNPAID_WEAR = 25;
/** A day with upkeep repairs less than a day without it breaks. */
const PAID_REPAIR = 10;

/** Coins per day for a building at its level, with its modules. 0 for an empty plot. */
export function upkeepOf({ buildingId, level, moduleIds }: Plot, content: SimContent): number {
  const building = buildingId === null ? undefined : content.buildingById.get(buildingId);
  return building
    ? moduleIds.reduce(
        (sum, id) => sum + (content.moduleById.get(id)?.play?.upkeep ?? 0),
        atLevel(building.levelTable.upkeep, level),
      )
    : 0;
}

/**
 * At the start of each day, after wages. Each building in turn gets all of its upkeep or none of it.
 * It goes to people from outside, so the coins leave the world.
 */
export function runUpkeep(
  world: WorldState,
  content: SimContent,
  report: (entry: DistrictReport) => void,
): void {
  const { tick } = world;
  if (tick === 0 || tick % content.ticksPerDay !== 0) {
    return;
  }
  for (const plot of world.plots) {
    const { id: plotId, buildingId } = plot;
    if (buildingId === null) {
      continue;
    }
    const cost = upkeepOf(plot, content);
    if (cost <= world.treasury) {
      world.treasury -= cost;
      world.moneyIssued -= cost;
      plot.wear = Math.max(plot.wear - PAID_REPAIR, 0);
      continue;
    }
    const before = plot.wear;
    plot.wear = Math.min(before + UNPAID_WEAR, WEAR_MAX);
    if (plot.wear === WEAR_MAX && before < WEAR_MAX) {
      chronicle(world, 'building_ruined', { contentId: buildingId, value: plotId });
    }
    report({ type: 'unpaid', tick, plotId, buildingId, wear: plot.wear });
  }
}
