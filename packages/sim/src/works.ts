import type { ItemId, ModuleId, OverseerDef, WorksCost } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import type {
  Command,
  CommandRejection,
  QueueModuleCommand,
  QueueRemovalCommand,
  QueueSwapCommand,
  QueueUpgradeCommand,
} from './commands.ts';
import { atLevel, MAX_BUILDING_LEVEL, type Plot, type Project, type ProjectKind } from './district.ts';
import { isAway } from './guild.ts';
import type { Person, Reason } from './minds.ts';
import { statOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** At this loyalty, it speaks neither for nor against taking charge. */
const NEUTRAL_LOYALTY = 40;
const POINTS_PER_LOYALTY = 2;
/** Taking a module out is less work than putting it in. Rounded up. */
const REMOVAL_WORK_DIVISOR = 3;
/** Of the goods in a module, this share can be used again. Rounded up. Coins are spent for good. */
const SALVAGE_DIVISOR = 2;

export type WorksOrder = QueueUpgradeCommand | QueueModuleCommand | QueueSwapCommand | QueueRemovalCommand;

export function isWorksOrder(command: Command): command is WorksOrder {
  return WORKS_ORDERS.includes(command.type);
}
const WORKS_ORDERS: readonly Command['type'][] = ['queueUpgrade', 'queueModule', 'queueSwap', 'queueRemoval'];

/** What works do to a building that stands. */
export type WorksTarget = Pick<Project, 'moduleId' | 'replacesId'> & { readonly kind: Exclude<ProjectKind, 'build'> };

function targetOf(order: WorksOrder): WorksTarget {
  switch (order.type) {
    case 'queueUpgrade':
      return { kind: 'upgrade', moduleId: null, replacesId: null };
    case 'queueModule':
      return { kind: 'module', moduleId: order.moduleId, replacesId: null };
    case 'queueSwap':
      return { kind: 'module', moduleId: order.moduleId, replacesId: order.replacesId };
    case 'queueRemoval':
      return { kind: 'remove', moduleId: order.moduleId, replacesId: null };
  }
}

/** The goods that come back when a module is taken out or replaced. */
export function salvageOf(content: SimContent, moduleId: ModuleId | null): Record<ItemId, number> {
  const play = moduleId === null ? null : content.moduleById.get(moduleId)?.play;
  return Object.fromEntries(
    (play?.stockCost ?? []).map(({ itemId, quantity }) => [itemId, Math.ceil(quantity / SALVAGE_DIVISOR)]),
  );
}

/** What an order takes, and what stands in its way. */
export interface WorksCheck {
  /** Null if it could start now. */
  readonly blockedBy: CommandRejection | null;
  /** What the person in charge thinks of it. They refuse below 0. Empty if it did not get that far. */
  readonly reasons: readonly Reason[];
  /** Null if the building cannot have this. */
  readonly plan: WorksPlan | null;
}

export interface WorksPlan extends WorksCost, OverseerDef {
  readonly project: Pick<Project, 'plotId' | 'kind' | 'buildingId' | 'moduleId' | 'replacesId'>;
  readonly minSkill: number;
  readonly jobIds: readonly string[];
}

/** What could be done to the building on this plot, or why nothing can. */
export function planWorks(
  world: WorldState,
  content: SimContent,
  plot: Plot,
  target: WorksTarget,
): WorksPlan | CommandRejection {
  const { id: plotId, buildingId, zoneId, level, moduleIds } = plot;
  const { kind, moduleId, replacesId } = target;
  if (buildingId === null) {
    return 'no_building';
  }
  const building = content.buildingById.get(buildingId);
  if (!building) {
    return 'unknown_building';
  }
  const isBusy = world.projects.some((project) => project.plotId === plotId);
  if (moduleId === null) {
    if (!building.upgrade) {
      return 'not_upgradable';
    }
    const { steps, jobIds, skillId, appeal } = building.upgrade;
    const step = level < MAX_BUILDING_LEVEL ? steps[level - 1] : undefined;
    if (!step) {
      return 'max_level';
    }
    if (isBusy) {
      return 'works_underway';
    }
    return { ...step, jobIds, skillId, appeal, project: { plotId, buildingId, ...target } };
  }
  const module = content.moduleById.get(moduleId);
  if (!module?.play) {
    return 'unknown_module';
  }
  const { play, installedBy } = module;
  if (kind === 'remove') {
    if (!moduleIds.includes(moduleId)) {
      return 'not_installed';
    }
    if (isBusy) {
      return 'works_underway';
    }
    return {
      skillId: play.skillId,
      minSkill: 1,
      // What someone thinks of a module says nothing about clearing it away, so only loyalty counts.
      appeal: {},
      coinCost: 0,
      stockCost: [],
      workTicks: Math.ceil(play.workTicks / REMOVAL_WORK_DIVISOR),
      jobIds: installedBy,
      project: { plotId, buildingId, ...target },
    };
  }
  if (!module.attachesTo.some((place) => place === buildingId || place === zoneId)) {
    return 'module_mismatch';
  }
  if (moduleIds.includes(moduleId)) {
    return 'already_installed';
  }
  if (replacesId !== null && !moduleIds.includes(replacesId)) {
    return 'not_installed';
  }
  if (isBusy) {
    return 'works_underway';
  }
  if (replacesId === null && moduleIds.length >= atLevel(building.levelTable.moduleSlots, level)) {
    return 'no_free_slot';
  }
  return { ...play, jobIds: installedBy, project: { plotId, buildingId, ...target } };
}

/** Something that fits a building, and who could take charge of it. For the host. */
export interface WorksOption extends WorksTarget {
  /** Ticks for one builder. 0 if something stands in the way. */
  readonly workTicks: number;
  /** Goods that come back from a module that has to go. */
  readonly salvage: Readonly<Record<ItemId, number>>;
  /** What stands in the way whoever is in charge. */
  readonly blockedBy: CommandRejection | null;
  /** Everyone whose job covers it. Empty if something stands in the way anyway. */
  readonly candidates: readonly WorksCandidate[];
}

export interface WorksCandidate extends Pick<WorksCheck, 'blockedBy' | 'reasons'> {
  readonly personId: number;
  /** In the skill it takes. */
  readonly skill: number;
  /** Coins they may still spend today. */
  readonly budgetLeft: number;
}

/**
 * The next level of a building, the modules that fit, each also in the place of every one that is there,
 * and taking those out again. Without what it cannot have or has already.
 */
export function listWorks(world: WorldState, content: SimContent, plot: Plot): WorksOption[] {
  const pointless: readonly string[] = ['no_building', 'unknown_building', 'not_upgradable', 'unknown_module', 'module_mismatch', 'already_installed'];
  const order = { plotId: plot.id, personId: 0 };
  const fitting = [...content.moduleById.keys()].sort();
  const installed = plot.moduleIds;
  const orders: WorksOrder[] = [
    { type: 'queueUpgrade', ...order },
    ...fitting.map((moduleId) => ({ type: 'queueModule', moduleId, ...order }) as const),
    ...fitting.flatMap((moduleId) =>
      installed.map((replacesId) => ({ type: 'queueSwap', moduleId, replacesId, ...order }) as const),
    ),
    ...installed.map((moduleId) => ({ type: 'queueRemoval', moduleId, ...order }) as const),
  ];
  return orders.flatMap((entry): WorksOption[] => {
    const target = targetOf(entry);
    const salvage = salvageOf(content, target.kind === 'remove' ? target.moduleId : target.replacesId);
    const plan = planWorks(world, content, plot, target);
    if (typeof plan === 'string') {
      return pointless.includes(plan) ? [] : [{ ...target, salvage, workTicks: 0, blockedBy: plan, candidates: [] }];
    }
    const candidates = world.appointments
      .filter(({ jobId }) => plan.jobIds.includes(jobId))
      .map(({ personId, budgetCap, budgetSpent }) => {
        const person = world.people.find(({ id }) => id === personId);
        const { blockedBy, reasons } = checkWorks(world, content, { ...entry, personId });
        const skill = person ? statOf(content, person, plan.skillId, { tick: world.tick }) : 0;
        return { personId, skill, budgetLeft: Math.max(budgetCap - budgetSpent, 0), blockedBy, reasons };
      });
    return [{ ...target, salvage, workTicks: plan.workTicks, blockedBy: null, candidates }];
  });
}

/** Whether someone can and will take charge. Chance has no part in it, so the answer is the same until something changes. */
export function checkWorks(world: WorldState, content: SimContent, order: WorksOrder): WorksCheck {
  const plot = world.plots.find(({ id }) => id === order.plotId);
  if (!plot) {
    return { blockedBy: 'unknown_plot', reasons: [], plan: null };
  }
  const plan = planWorks(world, content, plot, targetOf(order));
  if (typeof plan === 'string') {
    return { blockedBy: plan, reasons: [], plan: null };
  }
  const { personId } = order;
  const unable = whyUnable(world, content, personId, plan);
  if (unable) {
    return { blockedBy: unable, reasons: [], plan };
  }
  const reasons = weighCharge(world, personId, plan);
  const willing = reasons.reduce((sum, { points }) => sum + points, 0) >= 0;
  return { blockedBy: willing ? whyUnaffordable(world, personId, plan) : 'staff_refused', reasons, plan };
}

function whyUnable(
  world: WorldState,
  content: SimContent,
  personId: number,
  { jobIds, skillId, minSkill }: WorksPlan,
): CommandRejection | null {
  const person = world.people.find(({ id }) => id === personId);
  if (!person) {
    return world.archive.some(({ id }) => id === personId) ? 'person_dead' : 'unknown_person';
  }
  if (!person.alive) {
    return 'person_dead';
  }
  const jobId = appointmentOf(world.appointments, personId)?.jobId;
  if (jobId === undefined) {
    return 'no_office';
  }
  if (!jobIds.includes(jobId)) {
    return 'wrong_job';
  }
  if (isAway(world, personId)) {
    return 'person_away';
  }
  return statOf(content, person, skillId, { tick: world.tick }) < minSkill ? 'rank_too_low' : null;
}

/** They need to trust whoever gave them the job, or to like the idea. */
function weighCharge({ people, appointments }: WorldState, personId: number, { appeal }: WorksPlan): Reason[] {
  const person: Person | undefined = people.find(({ id }) => id === personId);
  const appointment = appointmentOf(appointments, personId);
  const reasons: Reason[] = (person?.traits ?? []).map((traitId) => ({
    code: 'trait',
    contentId: traitId,
    personId: null,
    points: appeal[traitId] ?? 0,
  }));
  if (appointment) {
    reasons.push({
      code: 'allegiance',
      contentId: null,
      personId: appointment.appointedById,
      points: (appointment.loyalty - NEUTRAL_LOYALTY) * POINTS_PER_LOYALTY,
    });
  }
  return reasons.filter(({ points }) => points !== 0);
}

function whyUnaffordable(
  { appointments, treasury, stock }: WorldState,
  personId: number,
  { coinCost, stockCost }: WorksPlan,
): CommandRejection | null {
  const appointment = appointmentOf(appointments, personId);
  if (!appointment || coinCost > appointment.budgetCap - appointment.budgetSpent) {
    return 'over_budget_cap';
  }
  if (coinCost > treasury) {
    return 'insufficient_treasury';
  }
  return stockCost.some(({ itemId, quantity }) => (stock[itemId] ?? 0) < quantity)
    ? 'insufficient_stock'
    : null;
}
