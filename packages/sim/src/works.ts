import type { ModuleId, OverseerDef, WorksCost } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import type { CommandRejection, QueueModuleCommand, QueueUpgradeCommand } from './commands.ts';
import { atLevel, MAX_BUILDING_LEVEL, type Plot, type Project } from './district.ts';
import { isAway } from './guild.ts';
import type { Person, Reason } from './minds.ts';
import { statOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** At this loyalty, it speaks neither for nor against taking charge. */
const NEUTRAL_LOYALTY = 40;
const POINTS_PER_LOYALTY = 2;

export type WorksOrder = QueueUpgradeCommand | QueueModuleCommand;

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
  readonly project: Pick<Project, 'plotId' | 'kind' | 'buildingId' | 'moduleId'>;
  readonly minSkill: number;
  readonly jobIds: readonly string[];
}

/** What could be done to the building on this plot, or why nothing can. */
export function planWorks(
  world: WorldState,
  content: SimContent,
  plot: Plot,
  moduleId: ModuleId | null,
): WorksPlan | CommandRejection {
  const { id: plotId, buildingId, zoneId, level, moduleIds } = plot;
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
    return { ...step, jobIds, skillId, appeal, project: { plotId, kind: 'upgrade', buildingId, moduleId } };
  }
  const module = content.moduleById.get(moduleId);
  if (!module?.play) {
    return 'unknown_module';
  }
  if (!module.attachesTo.some((place) => place === buildingId || place === zoneId)) {
    return 'module_mismatch';
  }
  if (moduleIds.includes(moduleId)) {
    return 'already_installed';
  }
  if (isBusy) {
    return 'works_underway';
  }
  if (moduleIds.length >= atLevel(building.levelTable.moduleSlots, level)) {
    return 'no_free_slot';
  }
  const { play, installedBy } = module;
  return { ...play, jobIds: installedBy, project: { plotId, kind: 'module', buildingId, moduleId } };
}

/** Something that fits a building, and who could take charge of it. For the host. */
export interface WorksOption {
  /** Null for the next level. */
  readonly moduleId: ModuleId | null;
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

/** The next level and the modules of a building, without those it cannot have or has already. */
export function listWorks(world: WorldState, content: SimContent, plot: Plot): WorksOption[] {
  const pointless: readonly string[] = ['no_building', 'unknown_building', 'not_upgradable', 'unknown_module', 'module_mismatch', 'already_installed'];
  return [null, ...[...content.moduleById.keys()].sort()].flatMap((moduleId): WorksOption[] => {
    const plan = planWorks(world, content, plot, moduleId);
    if (typeof plan === 'string') {
      return pointless.includes(plan) ? [] : [{ moduleId, blockedBy: plan, candidates: [] }];
    }
    const candidates = world.appointments
      .filter(({ jobId }) => plan.jobIds.includes(jobId))
      .map(({ personId, budgetCap, budgetSpent }) => {
        const person = world.people.find(({ id }) => id === personId);
        const order = { plotId: plot.id, personId };
        const { blockedBy, reasons } = checkWorks(
          world,
          content,
          moduleId === null ? { type: 'queueUpgrade', ...order } : { type: 'queueModule', moduleId, ...order },
        );
        const skill = person ? statOf(content, person, plan.skillId, { tick: world.tick }) : 0;
        return { personId, skill, budgetLeft: Math.max(budgetCap - budgetSpent, 0), blockedBy, reasons };
      });
    return [{ moduleId, blockedBy: null, candidates }];
  });
}

/** Whether someone can and will take charge. Chance has no part in it, so the answer is the same until something changes. */
export function checkWorks(world: WorldState, content: SimContent, order: WorksOrder): WorksCheck {
  const plot = world.plots.find(({ id }) => id === order.plotId);
  if (!plot) {
    return { blockedBy: 'unknown_plot', reasons: [], plan: null };
  }
  const plan = planWorks(world, content, plot, order.type === 'queueModule' ? order.moduleId : null);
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
