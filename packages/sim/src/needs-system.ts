import { clamp, NEED_MAX } from './minds.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Every need rises, except those that the current activity relieves. */
export function runNeedsSystem(world: WorldState, content: SimContent): void {
  for (const person of world.people) {
    if (!person.alive) {
      continue;
    }
    const activity = person.activityId === null ? null : content.activityById.get(person.activityId);
    for (const { id, risePerTick } of content.needs) {
      const relief = activity?.relief[id];
      const change = relief === undefined ? risePerTick : -relief;
      person.needs[id] = clamp((person.needs[id] ?? 0) + change, 0, NEED_MAX);
    }
  }
}
