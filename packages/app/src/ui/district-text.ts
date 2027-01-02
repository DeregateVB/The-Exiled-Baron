import type { BuildingDef, BuildingId, ContentPack, TierId, ZoneId } from '@exiled-baron/content';
import type { PlotSnapshot, ProjectSnapshot, VillageSnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins } from './words.ts';

/** Words for the land. No DOM, so it can be tested anywhere. */
export interface DistrictText {
  zone(id: ZoneId | null): string;
  building(id: BuildingId): string;
  tier(id: TierId): string;
}

export function createDistrictText({ zones, buildings, tiers }: ContentPack): DistrictText {
  const labels = new Map<string, string>(
    [...zones, ...buildings, ...tiers].map(({ id, label }) => [id, label]),
  );
  const label = (id: string): string => labels.get(id) ?? id;
  return { zone: (id) => (id === null ? 'No zone' : label(id)), building: label, tier: label };
}

/** "Hamlet: 10 people, 12 beds, 1 building, average hazard 8". */
export function villageLine(village: VillageSnapshot, text: DistrictText): string {
  const { tierId, population, beds, buildings, averageHazard } = village;
  const people = `${population} ${population === 1 ? 'person' : 'people'}`;
  const standing = `${buildings} ${buildings === 1 ? 'building' : 'buildings'}`;
  return `${text.tier(tierId)}: ${people}, ${beds} beds, ${standing}, average hazard ${averageHazard}`;
}

/** What the next tier asks for. It is compared once per day. */
export function nextTierLine({ tiers }: ContentPack, tierId: TierId): string {
  const index = tiers.findIndex(({ id }) => id === tierId);
  const limit = `Up to ${tiers[index]?.populationLimit ?? 0} people can live here now.`;
  const next = tiers[index + 1];
  return next
    ? `${limit} ${next.label} needs ${next.minPopulation} people, ${next.minBuildings} buildings and an average hazard of ${next.maxHazard} or less.`
    : `${limit} There is no larger tier.`;
}

/** What stands or is being built on a plot. */
export function plotUse(
  { id, buildingId }: PlotSnapshot,
  projects: readonly ProjectSnapshot[],
  text: DistrictText,
): string {
  const project = projects.find(({ plotId }) => plotId === id);
  if (project) {
    return `${text.building(project.buildingId)} ${percentDone(project)}%`;
  }
  return buildingId === null ? 'Empty' : text.building(buildingId);
}

/** Where road and river lead: "Road \u2190\u2192, River \u2191". Empty without either. */
export function plotLinks(plot: PlotSnapshot, plots: readonly PlotSnapshot[]): string {
  const arrows = (to: readonly number[]): string =>
    to
      .map((id) => plots.find((other) => other.id === id))
      .map((other) => {
        if (!other) {
          return '';
        }
        if (other.y !== plot.y) {
          return other.y < plot.y ? '\u2191' : '\u2193';
        }
        return other.x < plot.x ? '\u2190' : '\u2192';
      })
      .join('');
  return [
    ...(plot.roadTo.length > 0 ? [`Road ${arrows(plot.roadTo)}`] : []),
    ...(plot.riverTo.length > 0 ? [`River ${arrows(plot.riverTo)}`] : []),
  ].join(', ');
}

/** One line per project, in the order in which they are built. */
export function projectLine(
  project: ProjectSnapshot,
  index: number,
  builders: readonly string[],
  text: DistrictText,
): string {
  const title = `${text.building(project.buildingId)} on plot ${project.plotId}: ${percentDone(project)}% done`;
  if (index > 0) {
    return `${title}, waiting its turn`;
  }
  return builders.length > 0 ? `${title}, ${builders.join(', ')} at work` : `${title}, nobody is working on it`;
}

/** "Smithy (40 coins, 2 Iron ingot)". */
export function buildingOption({ label, coinCost, stockCost }: BuildingDef, format: Formatter): string {
  const goods = format.goods(
    Object.fromEntries(stockCost.map(({ itemId, quantity }) => [itemId, quantity])),
  );
  return `${label} (${[coins(coinCost), ...(goods ? [goods] : [])].join(', ')})`;
}

function percentDone({ workDone, workTicks }: ProjectSnapshot): number {
  return Math.floor((workDone * 100) / workTicks);
}
