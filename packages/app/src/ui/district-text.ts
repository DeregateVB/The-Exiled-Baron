import type { BuildingDef, BuildingId, ContentPack, ModuleId, TierId, WorksCost, ZoneId } from '@exiled-baron/content';
import { MAX_BUILDING_LEVEL, WEAR_MAX, WORN } from '@exiled-baron/content';
import type { Command, WorksCandidate, WorksOption } from '@exiled-baron/sim';
import type { PlotSnapshot, ProjectSnapshot, VillageSnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins } from './words.ts';

/** Words for the land. No DOM, so it can be tested anywhere. */
export interface DistrictText {
  zone(id: ZoneId | null): string;
  building(id: BuildingId): string;
  module(id: ModuleId): string;
  tier(id: TierId): string;
}

export function createDistrictText({ zones, buildings, modules, tiers }: ContentPack): DistrictText {
  const labels = new Map<string, string>(
    [...zones, ...buildings, ...modules, ...tiers].map(({ id, label }) => [id, label]),
  );
  const label = (id: string): string => labels.get(id) ?? id;
  return { zone: (id) => (id === null ? 'No zone' : label(id)), building: label, module: label, tier: label };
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
  { id, buildingId, level, wear }: Pick<PlotSnapshot, 'id' | 'buildingId' | 'level' | 'wear'>,
  projects: readonly ProjectSnapshot[],
  text: DistrictText,
): string {
  const project = projects.find(({ plotId }) => plotId === id);
  if (buildingId === null) {
    return project ? `${text.building(project.buildingId)} ${percentDone(project)}%` : 'Empty';
  }
  return [
    `${text.building(buildingId)}${level > 1 ? ` ${level}` : ''}`,
    ...(wear >= WORN ? [wearWord(wear)] : []),
    ...(project ? [`works ${percentDone(project)}%`] : []),
  ].join(', ');
}

export function wearWord(wear: number): string {
  if (wear >= WEAR_MAX) {
    return 'in ruins';
  }
  return wear >= WORN ? 'worn out' : 'in need of repair';
}

/** What the player should know about a building that stands. Empty for an empty plot. */
export function buildingState(
  { buildingId, level, moduleIds, wear, upkeep }: PlotSnapshot,
  content: ContentPack,
  text: DistrictText,
): string[] {
  const building = content.buildings.find(({ id }) => id === buildingId);
  if (!building) {
    return [];
  }
  const { upgrade, about, levelTable } = building;
  const slots = levelTable.moduleSlots[level - 1] ?? 0;
  const hasModules = content.modules.some(({ play, attachesTo }) => play && attachesTo.some((place) => place === buildingId));
  const names = moduleIds.map(text.module).join(', ');
  return [
    ...(about === null ? [] : [about]),
    ...(upgrade ? [`Level ${level} of ${MAX_BUILDING_LEVEL}`] : []),
    upkeep > 0 ? `Upkeep: ${coins(upkeep)} per day` : 'No upkeep',
    ...(wear > 0
      ? [`Wear: ${wear} of ${WEAR_MAX}, ${wearWord(wear)}. ${wearEffect(wear)} Days with upkeep repair it slowly.`]
      : []),
    ...(hasModules || names ? [`Modules: ${names || 'none'} (${moduleIds.length} of ${slots} ${slots === 1 ? 'slot' : 'slots'})`] : []),
  ];
}

function wearEffect(wear: number): string {
  if (wear >= WEAR_MAX) {
    return 'It does nothing any more.';
  }
  return wear >= WORN ? 'It works one level lower.' : `From ${WORN} on it works one level lower.`;
}

/** Tells the works of one building apart. */
export function worksKey({ kind, moduleId, replacesId }: WorksOption): string {
  return [kind, moduleId ?? '', replacesId ?? ''].join(' ');
}

export function worksCommand({ kind, moduleId, replacesId }: WorksOption, plotId: number, personId: number): Command {
  if (moduleId === null) {
    return { type: 'queueUpgrade', plotId, personId };
  }
  if (kind === 'remove') {
    return { type: 'queueRemoval', plotId, moduleId, personId };
  }
  return replacesId === null
    ? { type: 'queueModule', plotId, moduleId, personId }
    : { type: 'queueSwap', plotId, moduleId, replacesId, personId };
}

/** Costs, skill and effect of a module or of the next level. Null if content does not have it. */
function worksNumbers(
  { buildingId, level }: PlotSnapshot,
  { kind, moduleId, replacesId }: WorksOption,
  { buildings, modules }: ContentPack,
) {
  if (moduleId !== null) {
    const entry = modules.find(({ id }) => id === moduleId);
    if (!entry?.play) {
      return null;
    }
    const { label, play, installedBy: jobIds } = entry;
    if (kind === 'remove') {
      const about = `The building loses what it does. ${play.about}`;
      return { ...play, title: `Take out ${label}`, jobIds, about, coinCost: 0, stockCost: [], minSkill: null, upkeep: -play.upkeep };
    }
    const old = modules.find(({ id }) => id === replacesId);
    return {
      ...play,
      title: old ? `${label} in place of ${old.label}` : label,
      jobIds,
      upkeep: play.upkeep - (old?.play?.upkeep ?? 0),
    };
  }
  const building = buildings.find(({ id }) => id === buildingId);
  const step = building?.upgrade?.steps[level - 1];
  if (!building?.upgrade || !step) {
    return null;
  }
  const { levelTable, upgrade } = building;
  const at = (values: readonly number[]): string => `${values[level - 1] ?? 0} to ${values[level] ?? 0}`;
  const beds = levelTable.beds[level] === levelTable.beds[level - 1] ? '' : `, beds from ${at(levelTable.beds)}`;
  const hasModules = modules.some(({ play, attachesTo }) => play && attachesTo.some((place) => place === buildingId));
  const slots = hasModules ? `, module slots from ${at(levelTable.moduleSlots)}` : '';
  const about = `Upkeep goes from ${at(levelTable.upkeep)}${slots}${beds}. The building does more of what it does, good and bad.`;
  return { ...upgrade, ...step, title: `Level ${level + 1}`, upkeep: 0, about };
}

/** "Oil Street-Post (15 coins, 1 Iron ingot)". */
export function worksOption(plot: PlotSnapshot, option: WorksOption, content: ContentPack, format: Formatter): string {
  const numbers = worksNumbers(plot, option, content);
  return numbers ? `${numbers.title} (${option.kind === 'remove' ? 'only work' : costs(numbers, format)})` : 'The highest level is reached';
}

/** What it does and takes. */
export function worksAbout(plot: PlotSnapshot, option: WorksOption, content: ContentPack, format: Formatter): string {
  const numbers = worksNumbers(plot, option, content);
  if (!numbers) {
    return '';
  }
  const { about, upkeep, jobIds, minSkill, skillId } = numbers;
  const extra = upkeep === 0 ? '' : ` Upkeep: ${coins(Math.abs(upkeep))} ${upkeep > 0 ? 'more' : 'less'} per day.`;
  const goods = format.goods(option.salvage);
  const back = goods ? ` ${goods} ${option.kind === 'remove' ? 'comes' : 'of the old one comes'} back.` : '';
  const who = content.jobs.filter(({ id }) => jobIds.some((jobId) => jobId === id)).map(({ id }) => format.job(id));
  const skill = content.skills.find(({ id }) => id === skillId)?.label ?? skillId;
  const needed = minSkill === null ? '' : ` with ${minSkill} in ${skill}`;
  return `${about}${extra}${back} Someone must take charge: ${who.join(' or ')}${needed}. While the works go on, the building does nothing else.`;
}

/** Whether the order would be accepted now, and if not, what the player could do about it. */
export function worksCheck(
  plot: PlotSnapshot,
  option: WorksOption,
  candidate: WorksCandidate | undefined,
  content: ContentPack,
  format: Formatter,
  refusals: Readonly<Record<string, string>>,
): string {
  if (option.blockedBy) {
    return `Not possible: ${refusals[option.blockedBy] ?? option.blockedBy}.`;
  }
  const numbers = worksNumbers(plot, option, content);
  if (!candidate || !numbers) {
    return 'Nobody holds a job that covers this.';
  }
  const name = format.person(candidate.personId);
  const skill = content.skills.find(({ id }) => id === numbers.skillId)?.label ?? numbers.skillId;
  switch (candidate.blockedBy) {
    case null:
      return `${name} would take charge.`;
    case 'rank_too_low':
      return `${name} has ${candidate.skill} in ${skill} and needs ${numbers.minSkill ?? 1}.`;
    case 'staff_refused': {
      const traits = new Map<string, string>(content.traits.map(({ id, label }) => [id, label]));
      const reasons = candidate.reasons
        .filter(({ points }) => points < 0)
        .map(({ code, contentId }) => (code === 'trait' ? (traits.get(contentId ?? '') ?? 'their character').toLowerCase() : 'not loyal enough'));
      return `${name} refuses: ${reasons.join(', ')}.`;
    }
    case 'over_budget_cap':
      return `${name} may still spend ${coins(candidate.budgetLeft)} today, and this costs ${numbers.coinCost}. Raise the daily budget in their mandate.`;
    default:
      return `Not possible under ${name}: ${refusals[candidate.blockedBy] ?? candidate.blockedBy}.`;
  }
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
  personName: (id: number) => string,
): string {
  const { kind, buildingId, moduleId, replacesId, plotId, overseerId } = project;
  const building = text.building(buildingId);
  const describe = (): string => {
    if (moduleId === null) {
      return kind === 'build' ? building : `Next level of ${building}`;
    }
    if (kind === 'remove') {
      return `Taking ${text.module(moduleId)} out of ${building}`;
    }
    const old = replacesId === null ? '' : ` in place of ${text.module(replacesId)}`;
    return `${text.module(moduleId)}${old} for ${building}`;
  };
  const charge = overseerId === null ? '' : `, ${personName(overseerId)} in charge`;
  const title = `${describe()} on plot ${plotId}: ${percentDone(project)}% done${charge}`;
  if (index > 0) {
    return `${title}, waiting its turn`;
  }
  return builders.length > 0 ? `${title}, ${builders.join(', ')} at work` : `${title}, nobody is working on it`;
}

/** "Smithy (40 coins, 2 Iron ingot)". */
export function buildingOption(building: BuildingDef, format: Formatter): string {
  return `${building.label} (${costs(building, format)})`;
}

function costs({ coinCost, stockCost }: WorksCost, format: Formatter): string {
  const goods = format.goods(
    Object.fromEntries(stockCost.map(({ itemId, quantity }) => [itemId, quantity])),
  );
  return [coins(coinCost), ...(goods ? [goods] : [])].join(', ');
}

function percentDone({ workDone, workTicks }: ProjectSnapshot): number {
  return Math.floor((workDone * 100) / workTicks);
}
