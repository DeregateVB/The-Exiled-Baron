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
    id: 'trait.bitter_mentor',
    label: 'Bitter mentor',
    activityScores: {},
    warmth: -1,
    // Shares what they know with friends, and with nobody else.
    effects: [
      { id: 'modify_stat', statId: 'stat.teaching', mode: 'pct', value: -100, when: { id: 'towards_stranger' } },
      { id: 'skill_gain', percent: 15, belowValue: 999 },
    ],
  },
  {
    id: 'trait.greedy',
    label: 'Greedy',
    activityScores: { 'activity.skim': 350, 'activity.muster': 150 },
    warmth: 0,
    effects: [],
  },
  {
    id: 'trait.gruff',
    label: 'Gruff',
    activityScores: { 'activity.chat': -100 },
    warmth: -2,
    effects: [],
  },
  {
    id: 'trait.hardworking',
    label: 'Hardworking',
    activityScores: {
      'activity.construct': 120,
      'activity.craft': 120,
      'activity.work': 120,
      'activity.idle': -50,
    },
    warmth: 0,
    effects: [],
  },
  {
    id: 'trait.hearty_eater',
    label: 'Hearty eater',
    activityScores: { 'activity.eat': 120 },
    warmth: 0,
    effects: [],
  },
  {
    id: 'trait.lazy',
    label: 'Lazy',
    activityScores: {
      'activity.construct': -150,
      'activity.craft': -150,
      'activity.dismantle': -150,
      'activity.work': -150,
      'activity.idle': 100,
      'activity.muster': -150,
      'activity.sleep': 50,
    },
    warmth: 0,
    effects: [],
  },
  {
    id: 'trait.overconfident',
    label: 'Overconfident',
    activityScores: { 'activity.muster': 50 },
    warmth: 0,
    // Takes every dungeon for easier than it is.
    effects: [{ id: 'modify_stat', statId: 'stat.nerve', mode: 'flat', value: 200, when: null }],
  },
  {
    id: 'trait.sociable',
    label: 'Sociable',
    activityScores: { 'activity.chat': 120 },
    warmth: 2,
    effects: [],
  },
];

export const jobs: readonly JobDef[] = [
  {
    id: 'job.artisan',
    label: 'Artisan',
    activityScores: {
      'activity.construct': 60,
      'activity.craft': 250,
      'activity.dismantle': 250,
      'activity.work': 40,
    },
    readiness: 0,
    craftTier: 300,
    dailyWage: 4,
    appoints: null,
    training: { 'skill.smithing': 8, 'skill.tanning': 8 },
  },
  {
    id: 'job.farmhand',
    label: 'Farmhand',
    activityScores: { 'activity.construct': 120, 'activity.work': 80 },
    readiness: 0,
    craftTier: 50,
    dailyWage: 2,
    appoints: null,
    training: { 'skill.survival': 8, 'skill.tanning': 4 },
  },
  {
    id: 'job.foreman',
    label: 'Foreman',
    activityScores: { 'activity.construct': 120, 'activity.work': 100, 'activity.appoint': 150 },
    readiness: 0,
    craftTier: 100,
    dailyWage: 4,
    appoints: 'job.farmhand',
    training: { 'skill.stewardship': 8, 'skill.teaching': 8 },
  },
  {
    id: 'job.guard',
    label: 'Guard',
    activityScores: { 'activity.work': 80, 'activity.muster': 100 },
    readiness: 15,
    craftTier: 0,
    dailyWage: 3,
    appoints: null,
    training: { 'skill.blade': 8, 'skill.shield': 8 },
  },
  {
    id: 'job.guard_captain',
    label: 'Guard captain',
    activityScores: { 'activity.work': 100, 'activity.appoint': 150, 'activity.muster': 50 },
    readiness: 20,
    craftTier: 0,
    dailyWage: 5,
    appoints: 'job.guard',
    training: { 'skill.shield': 8, 'skill.teaching': 8 },
  },
  {
    id: 'job.steward',
    label: 'Steward',
    activityScores: { 'activity.work': 100, 'activity.appoint': 150, 'activity.muster': -100 },
    readiness: 0,
    craftTier: 0,
    dailyWage: 6,
    appoints: 'job.foreman',
    training: { 'skill.appraising': 6, 'skill.stewardship': 14 },
  },
];

/** Every kind of work is as good as any other. */
const WORKING_HOURS = {
  'activity.construct': 250,
  'activity.craft': 250,
  'activity.dismantle': 250,
  'activity.work': 250,
} as const;

export const routines: readonly RoutineDef[] = [
  {
    id: 'routine.night_watch',
    label: 'Night watch',
    blocks: [
      { startTick: 0, activityScores: { 'activity.sleep': 500 } },
      { startTick: 700, activityScores: { 'activity.eat': 200, 'activity.idle': 100 } },
      { startTick: 900, activityScores: { 'activity.chat': 150, 'activity.idle': 150 } },
      { startTick: 1500, activityScores: WORKING_HOURS },
    ],
  },
  {
    id: 'routine.village_day',
    label: 'Village day',
    blocks: [
      { startTick: 0, activityScores: WORKING_HOURS },
      { startTick: 700, activityScores: { 'activity.eat': 200, 'activity.chat': 100 } },
      { startTick: 900, activityScores: WORKING_HOURS },
      {
        startTick: 1500,
        activityScores: {
          'activity.chat': 200,
          'activity.construct': -150,
          'activity.craft': -150,
          'activity.dismantle': -150,
          'activity.eat': 150,
          'activity.idle': 150,
          'activity.work': -150,
        },
      },
      { startTick: 1750, activityScores: { 'activity.sleep': 500 } },
    ],
  },
];
