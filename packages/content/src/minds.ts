import type { JobDef, NeedDef, RoutineDef, TraitDef } from './types.ts';

/** Four real minutes at ten ticks per second. Tick 0 of a day is the early morning. */
export const ticksPerDay = 2400;

export const needs: readonly NeedDef[] = [
  { id: 'need.company', label: 'Company', risePerTick: 3 },
  { id: 'need.food', label: 'Food', risePerTick: 6 },
  { id: 'need.rest', label: 'Rest', risePerTick: 4 },
];

export const traits: readonly TraitDef[] = [
  {
    id: 'trait.greedy',
    label: 'Greedy',
    activityScores: { 'activity.skim': 350, 'activity.muster': 150 },
    warmth: 0,
  },
  {
    id: 'trait.gruff',
    label: 'Gruff',
    activityScores: { 'activity.chat': -100 },
    warmth: -2,
  },
  {
    id: 'trait.hardworking',
    label: 'Hardworking',
    activityScores: { 'activity.work': 120, 'activity.idle': -50 },
    warmth: 0,
  },
  {
    id: 'trait.hearty_eater',
    label: 'Hearty eater',
    activityScores: { 'activity.eat': 120 },
    warmth: 0,
  },
  {
    id: 'trait.lazy',
    label: 'Lazy',
    activityScores: {
      'activity.work': -150,
      'activity.idle': 100,
      'activity.muster': -150,
      'activity.sleep': 50,
    },
    warmth: 0,
  },
  {
    id: 'trait.sociable',
    label: 'Sociable',
    activityScores: { 'activity.chat': 120 },
    warmth: 2,
  },
];

export const jobs: readonly JobDef[] = [
  {
    id: 'job.farmhand',
    label: 'Farmhand',
    activityScores: { 'activity.work': 80 },
    readiness: 0,
    dailyWage: 2,
    appoints: null,
  },
  {
    id: 'job.foreman',
    label: 'Foreman',
    activityScores: { 'activity.work': 100, 'activity.appoint': 150 },
    readiness: 0,
    dailyWage: 4,
    appoints: 'job.farmhand',
  },
  {
    id: 'job.guard',
    label: 'Guard',
    activityScores: { 'activity.work': 80, 'activity.muster': 100 },
    readiness: 15,
    dailyWage: 3,
    appoints: null,
  },
  {
    id: 'job.guard_captain',
    label: 'Guard captain',
    activityScores: { 'activity.work': 100, 'activity.appoint': 150, 'activity.muster': 50 },
    readiness: 20,
    dailyWage: 5,
    appoints: 'job.guard',
  },
  {
    id: 'job.steward',
    label: 'Steward',
    activityScores: { 'activity.work': 100, 'activity.appoint': 150, 'activity.muster': -100 },
    readiness: 0,
    dailyWage: 6,
    appoints: 'job.foreman',
  },
];

export const routines: readonly RoutineDef[] = [
  {
    id: 'routine.night_watch',
    label: 'Night watch',
    blocks: [
      { startTick: 0, activityScores: { 'activity.sleep': 500 } },
      { startTick: 700, activityScores: { 'activity.eat': 200, 'activity.idle': 100 } },
      { startTick: 900, activityScores: { 'activity.chat': 150, 'activity.idle': 150 } },
      { startTick: 1500, activityScores: { 'activity.work': 250 } },
    ],
  },
  {
    id: 'routine.village_day',
    label: 'Village day',
    blocks: [
      { startTick: 0, activityScores: { 'activity.work': 250 } },
      { startTick: 700, activityScores: { 'activity.eat': 200, 'activity.chat': 100 } },
      { startTick: 900, activityScores: { 'activity.work': 250 } },
      {
        startTick: 1500,
        activityScores: {
          'activity.chat': 200,
          'activity.eat': 150,
          'activity.idle': 150,
          'activity.work': -150,
        },
      },
      { startTick: 1750, activityScores: { 'activity.sleep': 500 } },
    ],
  },
];
