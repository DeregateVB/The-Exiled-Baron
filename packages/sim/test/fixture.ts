import type { ContentPack } from '@exiled-baron/content';
import { MS_PER_TICK, type Simulation } from '../src/index.ts';

/** Fixed content, so tuning the real game data never changes the reference hash. */
export const fixtureContent = {
  activities: [
    {
      id: 'activity.gossip',
      label: 'Gossip',
      minTicks: 2,
      maxTicks: 6,
      baseScore: 20,
      workPriorityScore: 0,
      relief: { 'need.talk': 900 },
      needsCompany: true,
      allowsCompany: true,
    },
    {
      id: 'activity.rest',
      label: 'Rest',
      minTicks: 2,
      maxTicks: 9,
      baseScore: 0,
      workPriorityScore: 0,
      relief: { 'need.sleep': 700 },
      needsCompany: false,
      allowsCompany: false,
    },
    {
      id: 'activity.toil',
      label: 'Toil',
      minTicks: 3,
      maxTicks: 12,
      baseScore: 20,
      workPriorityScore: 200,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
    },
    {
      id: 'activity.wander',
      label: 'Wander',
      minTicks: 1,
      maxTicks: 5,
      baseScore: 130,
      workPriorityScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: true,
    },
  ],
  items: [{ id: 'item.turnip', label: 'Turnip' }],
  needs: [
    { id: 'need.sleep', label: 'Sleep', risePerTick: 200 },
    { id: 'need.talk', label: 'Talk', risePerTick: 150 },
  ],
  traits: [
    { id: 'trait.busy', label: 'Busy', activityScores: { 'activity.toil': 90 }, warmth: 0 },
    { id: 'trait.warm', label: 'Warm', activityScores: { 'activity.gossip': 60 }, warmth: 3 },
  ],
  jobs: [
    { id: 'job.chief', label: 'Chief', activityScores: { 'activity.toil': 40 } },
    { id: 'job.helper', label: 'Helper', activityScores: { 'activity.toil': 30 } },
  ],
  routines: [
    {
      id: 'routine.plain',
      label: 'Plain',
      blocks: [
        { startTick: 0, activityScores: { 'activity.toil': 150 } },
        { startTick: 60, activityScores: { 'activity.rest': 200 } },
      ],
    },
  ],
  cast: [
    {
      id: 'cast.ann',
      name: 'Ann',
      traits: ['trait.busy'],
      routineId: 'routine.plain',
      role: { jobId: 'job.chief', appointedBy: null, mandateScope: 'village' },
    },
    {
      id: 'cast.ben',
      name: 'Ben',
      traits: ['trait.warm'],
      routineId: 'routine.plain',
      role: { jobId: 'job.helper', appointedBy: 'cast.ann', mandateScope: 'crew' },
    },
    {
      id: 'cast.cat',
      name: 'Cat',
      traits: [],
      routineId: 'routine.plain',
      role: { jobId: 'job.helper', appointedBy: 'cast.ben', mandateScope: 'self' },
    },
    {
      id: 'cast.dan',
      name: 'Dan',
      traits: ['trait.busy', 'trait.warm'],
      routineId: 'routine.plain',
      role: null,
    },
  ],
  ticksPerDay: 100,
} as const satisfies ContentPack;

/** Four people of the cast and four strangers. */
export const options = { seed: 20270101, population: 8, content: fixtureContent as ContentPack };

export function runTicks(simulation: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    simulation.advance(MS_PER_TICK);
  }
}
