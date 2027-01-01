import type { JobId } from '@exiled-baron/content';
import { appointmentOf, type Mandate, MANDATE_SCOPES, RISK_TOLERANCES } from './appointments.ts';
import { appoint, endAppointment } from './office.ts';
import type { SimContent } from './sim-content.ts';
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

export type Command =
  | SetWorkPriorityCommand
  | AppointCommand
  | DismissCommand
  | UpdateMandateCommand;

/** Permanent codes. Turning them into words is the host's job. */
export type CommandRejection =
  /** A value is missing, of the wrong kind or out of range. */
  | 'invalid_command'
  | 'unknown_person'
  | 'unknown_job'
  | 'already_in_office'
  | 'no_office';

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
 * Checks what no other command can change: the values, and that the person and the
 * job exist. Returns a copy with only the known fields, so that it can be saved.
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
    default:
      throw new CommandError('invalid_command', 'Unknown type of command');
  }
}

function assertPersonExists(world: WorldState, personId: number): void {
  if (!world.people.some(({ id }) => id === personId)) {
    throw new CommandError('unknown_person', `There is no person ${personId}`);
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
): CommandRejection | null {
  if (command.type === 'setWorkPriority') {
    world.workPriority = command.value;
    return null;
  }
  const { personId } = command;
  if (!world.people.some(({ id }) => id === personId)) {
    return 'unknown_person';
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
    endAppointment(world, personId, 'dismissed');
  } else {
    const { mandateScope, budgetCap, riskTolerance } = command;
    Object.assign(appointment, { mandateScope, budgetCap, riskTolerance } satisfies Mandate);
  }
  return null;
}
