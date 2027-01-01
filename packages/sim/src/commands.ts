import type { WorldState } from './world.ts';

export interface SetWorkPriorityCommand {
  readonly type: 'setWorkPriority';
  /** Integer from 0 to 100. */
  readonly value: number;
}

export type Command = SetWorkPriorityCommand;

/** A command together with the tick that applied it. A list of these replays a run. */
export interface LoggedCommand {
  readonly tick: number;
  readonly command: Command;
}

export function assertValidCommand(command: Command): void {
  if (!Number.isSafeInteger(command.value) || command.value < 0 || command.value > 100) {
    throw new RangeError(`Work priority must be an integer from 0 to 100, got ${command.value}`);
  }
}

export function applyCommand(world: WorldState, command: Command): void {
  world.workPriority = command.value;
}
