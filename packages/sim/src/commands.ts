import type { BuildingId, DungeonId, JobId, ModuleId, ZoneId } from '@exiled-baron/content';
import { appointmentOf, type Mandate, MANDATE_SCOPES, RISK_TOLERANCES } from './appointments.ts';
import type { DistrictReport } from './district.ts';
import { expeditionFor, MAX_PARTY_SIZE, postBounty, withdrawBounty } from './guild.ts';
import { appoint, endAppointment } from './office.ts';
import { cancelProject, queueProject } from './projects.ts';
import type { SimContent } from './sim-content.ts';
import { checkWorks, isWorksOrder } from './works.ts';
import type { WorldState } from './world.ts';

export interface SetWorkPriorityCommand {
  readonly type: 'setWorkPriority';
  /** Integer from 0 to 100. */
  readonly value: number;
}

/** Gives a job to someone who has none, directly under the player. */
export interface AppointCommand extends Mandate {
  readonly type: 'appoint';
  readonly personId: number;
  readonly jobId: JobId;
}

/** Takes anyone's job away, whoever gave it to them. */
export interface DismissCommand {
  readonly type: 'dismiss';
  readonly personId: number;
}

/** Changes what someone may do in their job. They keep their helpers, tenure and loyalty. */
export interface UpdateMandateCommand extends Mandate {
  readonly type: 'updateMandate';
  readonly personId: number;
}

/** Moves coins from the treasury into escrow, for whoever goes to a dungeon and succeeds. */
export interface PostBountyCommand {
  readonly type: 'postBounty';
  readonly dungeonId: DungeonId;
  /** Coins for the whole party. */
  readonly reward: number;
  /** From 1 to MAX_PARTY_SIZE. */
  readonly minPartySize: number;
}

/** Refunds a bounty, unless a party is already away for it. */
export interface CancelBountyCommand {
  readonly type: 'cancelBounty';
  readonly bountyId: number;
}

/** Says what a plot is meant for. Free, as long as nothing stands or is planned there. */
export interface SetZoneCommand {
  readonly type: 'setZone';
  readonly plotId: number;
  readonly zoneId: ZoneId;
}

/** Orders a building. Its costs leave the treasury and the stock at once. */
export interface QueueBuildCommand {
  readonly type: 'queueBuild';
  readonly plotId: number;
  readonly buildingId: BuildingId;
}

/**
 * Has someone raise a building by one level. They must hold the right job, know enough and agree, and
 * the costs must fit into what is left of their budget for the day.
 */
export interface QueueUpgradeCommand {
  readonly type: 'queueUpgrade';
  readonly plotId: number;
  /** Who is in charge. */
  readonly personId: number;
}

/** Has someone put a module into a free slot of a building, under the same conditions. */
export interface QueueModuleCommand {
  readonly type: 'queueModule';
  readonly plotId: number;
  readonly moduleId: ModuleId;
  readonly personId: number;
}

/** Has someone put a module into the place of another, under the same conditions. Needs no free slot. */
export interface QueueSwapCommand {
  readonly type: 'queueSwap';
  readonly plotId: number;
  readonly moduleId: ModuleId;
  /** What has to go. It stays until the works are finished. */
  readonly replacesId: ModuleId;
  readonly personId: number;
}

/** Has someone take a module out of a building. Costs only work, and any skill will do. */
export interface QueueRemovalCommand {
  readonly type: 'queueRemoval';
  readonly plotId: number;
  readonly moduleId: ModuleId;
  readonly personId: number;
}

/** Ends a project of any kind. What was not spent on work yet comes back. */
export interface CancelBuildCommand {
  readonly type: 'cancelBuild';
  readonly plotId: number;
}

export type Command =
  | SetWorkPriorityCommand
  | AppointCommand
  | DismissCommand
  | UpdateMandateCommand
  | PostBountyCommand
  | CancelBountyCommand
  | SetZoneCommand
  | QueueBuildCommand
  | QueueUpgradeCommand
  | QueueModuleCommand
  | QueueSwapCommand
  | QueueRemovalCommand
  | CancelBuildCommand;

/** Permanent codes. Turning them into words is the host's job. */
export type CommandRejection =
  /** A value is missing, of the wrong kind or out of range. */
  | 'invalid_command'
  | 'unknown_person'
  | 'unknown_job'
  | 'already_in_office'
  | 'no_office'
  | 'person_dead'
  | 'unknown_dungeon'
  /** The treasury does not hold the coins when the order takes effect. */
  | 'insufficient_treasury'
  /** There never was such a bounty, or it is paid or cancelled. */
  | 'unknown_bounty'
  /** A party is away for it. */
  | 'bounty_active'
  | 'unknown_plot'
  | 'unknown_zone'
  | 'unknown_building'
  /** Something stands or is planned there. */
  | 'plot_occupied'
  /** The building belongs in another zone. */
  | 'zone_mismatch'
  /** The goods it takes are not in stock when the order takes effect. */
  | 'insufficient_stock'
  /** Nothing is being built there. */
  | 'no_project'
  /** Nothing stands there. */
  | 'no_building'
  /** There is a project for the building already. */
  | 'works_underway'
  | 'not_upgradable'
  | 'max_level'
  /** There is no such module, or it is not playable yet. */
  | 'unknown_module'
  /** The module belongs into other buildings. */
  | 'module_mismatch'
  | 'already_installed'
  | 'no_free_slot'
  /** What should be taken out or replaced is not in the building. */
  | 'not_installed'
  /** Their job does not cover these works. */
  | 'wrong_job'
  /** They are on an expedition. */
  | 'person_away'
  /** They do not know enough about it. */
  | 'rank_too_low'
  /** They do not want to. */
  | 'staff_refused'
  /** It costs more than they may still spend today. */
  | 'over_budget_cap';

/** A command together with the tick that took it. A list of these replays a run. */
export interface LoggedCommand {
  readonly tick: number;
  readonly command: Command;
  /** Only there if the world had changed so that the command was refused. It then did nothing. */
  readonly rejected?: CommandRejection;
}

export class CommandError extends RangeError {
  readonly code: CommandRejection;

  constructor(code: CommandRejection, message: string) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
  }
}

/**
 * Checks what no other command can change: the values, and that the person, job or
 * dungeon exists. Coins are counted only on the tick, because waiting orders may move them. Returns a copy with only the known fields, so that it can be saved.
 */
export function checkCommand(world: WorldState, content: SimContent, command: Command): Command {
  switch (command.type) {
    case 'setWorkPriority': {
      const { type, value } = command;
      if (!Number.isSafeInteger(value) || value < 0 || value > 100) {
        throw new CommandError(
          'invalid_command',
          `Work priority must be an integer from 0 to 100, got ${value}`,
        );
      }
      return { type, value };
    }
    case 'appoint': {
      const { type, personId, jobId } = command;
      assertPersonExists(world, personId);
      if (!content.jobById.has(jobId)) {
        throw new CommandError('unknown_job', `There is no ${jobId}`);
      }
      return { type, personId, jobId, ...checkMandate(command) };
    }
    case 'dismiss': {
      const { type, personId } = command;
      assertPersonExists(world, personId);
      return { type, personId };
    }
    case 'updateMandate': {
      const { type, personId } = command;
      assertPersonExists(world, personId);
      return { type, personId, ...checkMandate(command) };
    }
    case 'postBounty': {
      const { type, dungeonId, reward, minPartySize } = command;
      if (
        !Number.isSafeInteger(reward) ||
        reward < 1 ||
        !Number.isSafeInteger(minPartySize) ||
        minPartySize < 1 ||
        minPartySize > MAX_PARTY_SIZE
      ) {
        throw new CommandError(
          'invalid_command',
          `Not a bounty: reward ${reward}, party of ${minPartySize}`,
        );
      }
      if (!content.dungeonById.has(dungeonId)) {
        throw new CommandError('unknown_dungeon', `There is no ${dungeonId}`);
      }
      return { type, dungeonId, reward, minPartySize };
    }
    case 'cancelBounty': {
      const { type, bountyId } = command;
      if (!Number.isSafeInteger(bountyId) || bountyId < 1) {
        throw new CommandError('invalid_command', `Not the number of a bounty: ${bountyId}`);
      }
      return { type, bountyId };
    }
    case 'setZone': {
      const { type, plotId, zoneId } = command;
      assertPlotExists(world, plotId);
      if (!content.zoneById.has(zoneId)) {
        throw new CommandError('unknown_zone', `There is no ${zoneId}`);
      }
      return { type, plotId, zoneId };
    }
    case 'queueBuild': {
      const { type, plotId, buildingId } = command;
      assertPlotExists(world, plotId);
      if (!content.buildingById.has(buildingId)) {
        throw new CommandError('unknown_building', `There is no ${buildingId}`);
      }
      return { type, plotId, buildingId };
    }
    case 'queueUpgrade': {
      const { type, plotId, personId } = command;
      assertPlotExists(world, plotId);
      assertPersonExists(world, personId);
      return { type, plotId, personId };
    }
    case 'queueModule':
    case 'queueRemoval': {
      const { type, plotId, moduleId, personId } = command;
      assertPlotExists(world, plotId);
      assertPersonExists(world, personId);
      assertModuleExists(content, moduleId);
      return { type, plotId, moduleId, personId };
    }
    case 'queueSwap': {
      const { type, plotId, moduleId, replacesId, personId } = command;
      assertPlotExists(world, plotId);
      assertPersonExists(world, personId);
      assertModuleExists(content, moduleId);
      assertModuleExists(content, replacesId);
      return { type, plotId, moduleId, replacesId, personId };
    }
    case 'cancelBuild': {
      const { type, plotId } = command;
      assertPlotExists(world, plotId);
      return { type, plotId };
    }
    default:
      throw new CommandError('invalid_command', 'Unknown type of command');
  }
}

function assertPersonExists(world: WorldState, personId: number): void {
  if (world.archive.some(({ id }) => id === personId)) {
    throw new CommandError('person_dead', `Person ${personId} died long ago`);
  }
  if (!world.people.some(({ id }) => id === personId)) {
    throw new CommandError('unknown_person', `There is no person ${personId}`);
  }
}

function assertPlotExists({ plots }: WorldState, plotId: number): void {
  if (!plots.some(({ id }) => id === plotId)) {
    throw new CommandError('unknown_plot', `There is no plot ${plotId}`);
  }
}

function assertModuleExists(content: SimContent, moduleId: ModuleId): void {
  if (!content.moduleById.get(moduleId)?.play) {
    throw new CommandError('unknown_module', `There is no playable ${moduleId}`);
  }
}

function checkMandate({ mandateScope, budgetCap, riskTolerance }: Mandate): Mandate {
  if (
    !MANDATE_SCOPES.includes(mandateScope) ||
    !RISK_TOLERANCES.includes(riskTolerance) ||
    !Number.isSafeInteger(budgetCap) ||
    budgetCap < 0
  ) {
    throw new CommandError(
      'invalid_command',
      `Not a mandate: scope ${mandateScope}, budget ${budgetCap}, risk ${riskTolerance}`,
    );
  }
  return { mandateScope, budgetCap, riskTolerance };
}

/**
 * Applies a command that `checkCommand` accepted. Earlier commands, a hire or content
 * removed since may stand in the way; then it changes nothing and returns why.
 */
export function applyCommand(
  world: WorldState,
  content: SimContent,
  command: Command,
  report: (entry: DistrictReport) => void,
): CommandRejection | null {
  if (command.type === 'setWorkPriority') {
    world.workPriority = command.value;
    return null;
  }
  if (command.type === 'postBounty') {
    if (!content.dungeonById.has(command.dungeonId)) {
      return 'unknown_dungeon';
    }
    if (command.reward > world.treasury) {
      return 'insufficient_treasury';
    }
    postBounty(world, command);
    return null;
  }
  if (command.type === 'cancelBounty') {
    const bounty = world.bounties.find(({ id }) => id === command.bountyId);
    if (!bounty) {
      return 'unknown_bounty';
    }
    if (expeditionFor(world, bounty.id)) {
      return 'bounty_active';
    }
    withdrawBounty(world, bounty);
    return null;
  }
  if (command.type === 'setZone' || command.type === 'queueBuild' || command.type === 'cancelBuild') {
    return applyToPlot(world, content, command);
  }
  if (isWorksOrder(command)) {
    const { personId } = command;
    const { blockedBy, plan } = checkWorks(world, content, command);
    const overseer = appointmentOf(world.appointments, personId);
    if (blockedBy || !plan || !overseer) {
      return blockedBy;
    }
    overseer.budgetSpent += plan.coinCost;
    queueProject(world, { ...plan.project, overseerId: personId }, plan);
    return null;
  }
  const { personId } = command;
  const person = world.people.find(({ id }) => id === personId);
  if (!person) {
    return world.archive.some(({ id }) => id === personId) ? 'person_dead' : 'unknown_person';
  }
  if (!person.alive) {
    return 'person_dead';
  }
  const appointment = appointmentOf(world.appointments, personId);
  if (command.type === 'appoint') {
    if (!content.jobById.has(command.jobId)) {
      return 'unknown_job';
    }
    if (appointment) {
      return 'already_in_office';
    }
    appoint(world, personId, command.jobId, null, command);
    return null;
  }
  if (!appointment) {
    return 'no_office';
  }
  if (command.type === 'dismiss') {
    endAppointment(world, personId, 'dismissed', report);
  } else {
    const { mandateScope, budgetCap, riskTolerance } = command;
    Object.assign(appointment, { mandateScope, budgetCap, riskTolerance } satisfies Mandate);
  }
  return null;
}

function applyToPlot(
  world: WorldState,
  content: SimContent,
  command: SetZoneCommand | QueueBuildCommand | CancelBuildCommand,
): CommandRejection | null {
  const plot = world.plots.find(({ id }) => id === command.plotId);
  if (!plot) {
    return 'unknown_plot';
  }
  const project = world.projects.find(({ plotId }) => plotId === plot.id);
  if (command.type === 'cancelBuild') {
    if (!project) {
      return 'no_project';
    }
    cancelProject(world, project);
    return null;
  }
  if (plot.buildingId !== null || project) {
    return 'plot_occupied';
  }
  if (command.type === 'setZone') {
    if (!content.zoneById.has(command.zoneId)) {
      return 'unknown_zone';
    }
    plot.zoneId = command.zoneId;
    return null;
  }
  const building = content.buildingById.get(command.buildingId);
  if (!building) {
    return 'unknown_building';
  }
  if (building.zoneId !== plot.zoneId) {
    return 'zone_mismatch';
  }
  if (building.coinCost > world.treasury) {
    return 'insufficient_treasury';
  }
  if (building.stockCost.some(({ itemId, quantity }) => (world.stock[itemId] ?? 0) < quantity)) {
    return 'insufficient_stock';
  }
  queueProject(
    world,
    { plotId: plot.id, kind: 'build', buildingId: building.id, moduleId: null, replacesId: null, overseerId: null },
    building,
  );
  return null;
}
