import type { ContentPack } from '@exiled-baron/content';

/** Fixed content, so tuning the real game data never changes the reference hash. */
export const fixtureContent: ContentPack = {
  activities: [
    { id: 'activity.rest', label: 'Rest', minTicks: 2, maxTicks: 9, weight: 10, workPriorityWeight: 0 },
    { id: 'activity.toil', label: 'Toil', minTicks: 3, maxTicks: 12, weight: 5, workPriorityWeight: 60 },
    { id: 'activity.wander', label: 'Wander', minTicks: 1, maxTicks: 5, weight: 10, workPriorityWeight: 0 },
  ],
};

export const options = { seed: 20270101, population: 8, content: fixtureContent };
