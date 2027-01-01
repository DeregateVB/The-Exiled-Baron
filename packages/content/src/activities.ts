import type { ActivityDef } from './types.ts';

export const activities: readonly ActivityDef[] = [
  {
    id: 'activity.eat',
    label: 'Eating',
    minTicks: 30,
    maxTicks: 60,
    weight: 20,
    workPriorityWeight: 0,
  },
  {
    id: 'activity.idle',
    label: 'Idling',
    minTicks: 20,
    maxTicks: 80,
    weight: 30,
    workPriorityWeight: 0,
  },
  {
    id: 'activity.sleep',
    label: 'Sleeping',
    minTicks: 200,
    maxTicks: 400,
    weight: 15,
    workPriorityWeight: 0,
  },
  {
    id: 'activity.work',
    label: 'Working',
    minTicks: 100,
    maxTicks: 300,
    weight: 20,
    workPriorityWeight: 80,
  },
];
