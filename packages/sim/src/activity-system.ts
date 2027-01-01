import type { ActivityDef } from '@exiled-baron/content';
import { nextInt, type RngState } from './rng.ts';
import type { WorldState } from './world.ts';

/** Minimal stub: each person finishes an activity, then picks another by weighted chance. */
export function runActivitySystem(world: WorldState, activities: readonly ActivityDef[]): void {
  const rng = world.rng.activity;
  for (const person of world.people) {
    if (person.ticksRemaining > 0) {
      person.ticksRemaining -= 1;
    }
    if (person.ticksRemaining === 0) {
      const next = chooseActivity(rng, activities, world.workPriority);
      person.activityId = next.id;
      person.ticksRemaining = nextInt(rng, next.minTicks, next.maxTicks);
    }
  }
}

function effectiveWeight(activity: ActivityDef, workPriority: number): number {
  return activity.weight + Math.floor((activity.workPriorityWeight * workPriority) / 100);
}

function chooseActivity(
  rng: RngState,
  activities: readonly ActivityDef[],
  workPriority: number,
): ActivityDef {
  const total = activities.reduce((sum, item) => sum + effectiveWeight(item, workPriority), 0);
  let roll = nextInt(rng, 1, total);
  for (const activity of activities) {
    roll -= effectiveWeight(activity, workPriority);
    if (roll <= 0) {
      return activity;
    }
  }
  throw new Error('Unreachable: the roll never exceeds the total weight');
}
