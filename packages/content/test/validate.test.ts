import { describe, expect, it } from 'vitest';
import { type ContentPack, content, validateContent } from '../src/index.ts';

/** The smallest pack that uses every kind of entry. */
const valid = {
  activities: [
    {
      id: 'activity.test',
      label: 'Test',
      minTicks: 1,
      maxTicks: 2,
      baseScore: 1,
      workPriorityScore: 0,
      relief: { 'need.test': 1 },
      needsCompany: false,
      allowsCompany: true,
      effect: null,
    },
  ],
  items: [{ id: 'item.turnip', label: 'Turnip' }],
  needs: [{ id: 'need.test', label: 'Test', risePerTick: 1 }],
  traits: [{ id: 'trait.test', label: 'Test', activityScores: { 'activity.test': -5 }, warmth: -1 }],
  jobs: [{ id: 'job.test', label: 'Test', activityScores: {}, dailyWage: 1, appoints: 'job.test' }],
  routines: [{ id: 'routine.test', label: 'Test', blocks: [{ startTick: 0, activityScores: {} }] }],
  cast: [
    {
      id: 'cast.ann',
      name: 'Ann',
      traits: ['trait.test'],
      routineId: 'routine.test',
      role: {
        jobId: 'job.test',
        appointedBy: null,
        mandateScope: 'crew',
        budgetCap: 1,
        riskTolerance: 1,
      },
    },
    {
      id: 'cast.ben',
      name: 'Ben',
      traits: [],
      routineId: 'routine.test',
      role: {
        jobId: 'job.test',
        appointedBy: 'cast.ann',
        mandateScope: 'self',
        budgetCap: 0,
        riskTolerance: 0,
      },
    },
  ],
  ticksPerDay: 10,
} as const satisfies ContentPack;

const [activity] = valid.activities;
const [item] = valid.items;
const [need] = valid.needs;
const [trait] = valid.traits;
const [job] = valid.jobs;
const [routine] = valid.routines;
const [ann, ben] = valid.cast;

describe('content validation', () => {
  it('accepts the shipped content and the pack used below', () => {
    expect(validateContent(content)).toEqual([]);
    expect(validateContent(valid)).toEqual([]);
  });

  it.each<[string, Partial<ContentPack>, string]>([
    ['duplicate IDs', { activities: [activity, activity] }, 'activity.test: duplicate ID'],
    ['malformed IDs', { items: [{ ...item, id: 'item.Bad Id' }] }, '"item.lower_snake_case"'],
    ['an empty label', { items: [{ ...item, label: ' ' }] }, 'item.turnip: label is empty'],
    ['fractions', { activities: [{ ...activity, baseScore: 1.5 }] }, 'baseScore must be an integer'],
    [
      'zero durations',
      { activities: [{ ...activity, minTicks: 0 }] },
      'minTicks must be an integer of at least 1',
    ],
    ['reversed durations', { activities: [{ ...activity, minTicks: 3 }] }, 'maxTicks is below minTicks'],
    [
      'nothing to do alone',
      { activities: [{ ...activity, needsCompany: true }] },
      'at least one activity must be possible alone',
    ],
    [
      'relief of an unknown need',
      { activities: [{ ...activity, relief: { 'need.test': 1, 'need.gone': 1 } }] },
      'activity.test: refers to unknown need.gone',
    ],
    ['a need nothing relieves', { activities: [{ ...activity, relief: {} }] }, 'no activity relieves it'],
    ['a need that never rises', { needs: [{ ...need, risePerTick: 0 }] }, 'risePerTick must be'],
    [
      'scores for an unknown activity',
      { traits: [{ ...trait, activityScores: { 'activity.gone': 1 } }] },
      'trait.test: refers to unknown activity.gone',
    ],
    [
      'fractional scores',
      { jobs: [{ ...job, activityScores: { 'activity.test': 0.5 } }] },
      'job.test: score of activity.test must be an integer',
    ],
    ['a routine without a start', { routines: [{ ...routine, blocks: [] }] }, 'must start at tick 0'],
    [
      'a routine longer than the day',
      { routines: [{ ...routine, blocks: [...routine.blocks, { startTick: 10, activityScores: {} }] }] },
      'block at 10 is out of order or outside the day',
    ],
    ['a nameless cast member', { cast: [{ ...ann, name: '' }] }, 'cast.ann: name is empty'],
    ['an unknown trait', { cast: [{ ...ann, traits: ['trait.gone'] }] }, 'unknown trait.gone'],
    [
      'a repeated trait',
      { cast: [{ ...ann, traits: ['trait.test', 'trait.test'] }] },
      'has the same trait twice',
    ],
    ['an unknown routine', { cast: [{ ...ann, routineId: 'routine.gone' }] }, 'unknown routine.gone'],
    [
      'an unknown job',
      { cast: [{ ...ann, role: { ...ann.role, jobId: 'job.gone' } }] },
      'unknown job.gone',
    ],
    [
      'skimming as the only thing to do alone',
      { activities: [{ ...activity, effect: { id: 'skim_coins', coins: 1 } }] },
      'at least one activity must be possible alone',
    ],
    [
      'an effect without coins',
      { activities: [{ ...activity, effect: { id: 'mint_coins', coins: 0 } }] },
      'coins of mint_coins must be an integer of at least 1',
    ],
    [
      'hiring without company',
      { activities: [{ ...activity, effect: { id: 'appoint_helper' } }] },
      'needs company exactly if its effect is appoint_helper',
    ],
    ['a negative wage', { jobs: [{ ...job, dailyWage: -1 }] }, 'dailyWage must be an integer of at least 0'],
    ['a job that gives an unknown one', { jobs: [{ ...job, appoints: 'job.gone' }] }, 'unknown job.gone'],
    [
      'a fractional budget',
      { cast: [{ ...ann, role: { ...ann.role, budgetCap: 0.5 } }] },
      'budgetCap must be an integer',
    ],
    ['a patron who comes later', { cast: [ben, ann] }, 'cast.ann must come earlier in the cast'],
    ['a patron without a role', { cast: [{ ...ann, role: null }, ben] }, 'and have a role'],
    [
      'someone who appoints themselves',
      { cast: [{ ...ann, role: { ...ann.role, appointedBy: 'cast.ann' } }] },
      'cast.ann must come earlier in the cast',
    ],
  ])('rejects %s', (_, change, message) => {
    expect(validateContent({ ...valid, ...change }).join('\n')).toContain(message);
  });
});
