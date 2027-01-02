import { clamp, NEED_MAX } from './minds.ts';
import type { SimContent } from './sim-content.ts';
import { effectsWith, placeEffects } from './building-effects.ts';
import type { WorldState } from './world.ts';

/** Every need rises, except those that the current activity relieves. */
export function runNeedsSystem(world: WorldState, content: SimContent): void {
  const extras = effectsWith(placeEffects(world, content), 'extra_relief');
  for (const person of world.people) {
    if (!person.alive) {
      continue;
    }
    const activity = person.activityId === null ? null : content.activityById.get(person.activityId);
    for (const { id, risePerTick } of content.needs) {
      const relief = activity?.relief[id];
      const extra = extras.reduce(
        (sum, { activityId, needId, points }) =>
          activityId === person.activityId && needId === id ? sum + points : sum,
        0,
      );
      const change = relief === undefined ? risePerTick : -(relief + extra);
      person.needs[id] = clamp((person.needs[id] ?? 0) + change, 0, NEED_MAX);
    }
  }
}
