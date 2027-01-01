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
      injuredScore: 0,
      relief: { 'need.talk': 900 },
      needsCompany: true,
      allowsCompany: true,
      effect: null,
    },
    {
      id: 'activity.rest',
      label: 'Rest',
      minTicks: 2,
      maxTicks: 9,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: { 'need.sleep': 700 },
      needsCompany: false,
      allowsCompany: false,
      effect: null,
    },
    {
      id: 'activity.toil',
      label: 'Toil',
      minTicks: 3,
      maxTicks: 12,
      baseScore: 20,
      workPriorityScore: 200,
      injuredScore: -100,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'mint_coins', coins: 1 },
    },
    {
      id: 'activity.wander',
      label: 'Wander',
      minTicks: 1,
      maxTicks: 5,
      baseScore: 130,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: true,
      effect: null,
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
    {
      id: 'job.chief',
      label: 'Chief',
      activityScores: { 'activity.toil': 40 },
      readiness: 20,
      dailyWage: 5,
      appoints: 'job.helper',
    },
    {
      id: 'job.helper',
      label: 'Helper',
      activityScores: { 'activity.toil': 30 },
      readiness: 5,
      dailyWage: 3,
      appoints: 'job.helper',
    },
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
  dungeons: [],
  cast: [
    {
      id: 'cast.ann',
      name: 'Ann',
      traits: ['trait.busy'],
      routineId: 'routine.plain',
      role: { jobId: 'job.chief', appointedBy: null, mandateScope: 'village', budgetCap: 9, riskTolerance: 1 },
    },
    {
      id: 'cast.ben',
      name: 'Ben',
      traits: ['trait.warm'],
      routineId: 'routine.plain',
      role: { jobId: 'job.helper', appointedBy: 'cast.ann', mandateScope: 'crew', budgetCap: 7, riskTolerance: 2 },
    },
    {
      id: 'cast.cat',
      name: 'Cat',
      traits: [],
      routineId: 'routine.plain',
      role: { jobId: 'job.helper', appointedBy: 'cast.ben', mandateScope: 'self', budgetCap: 0, riskTolerance: 0 },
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

/** The same village, where people may also hire and skim. */
export const officeContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      id: 'activity.hire',
      label: 'Hire',
      minTicks: 2,
      maxTicks: 4,
      baseScore: 200,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: true,
      allowsCompany: false,
      effect: { id: 'appoint_helper' },
    },
    {
      id: 'activity.pilfer',
      label: 'Pilfer',
      minTicks: 2,
      maxTicks: 4,
      baseScore: 200,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'skim_coins', coins: 2 },
    },
  ],
  traits: [
    ...fixtureContent.traits,
    { id: 'trait.grabby', label: 'Grabby', activityScores: { 'activity.pilfer': 500 }, warmth: 0 },
  ],
};

/** The same village next to a dungeon. Whoever has `trait.bold` always takes a bounty. */
export const guildContent: ContentPack = {
  ...fixtureContent,
  activities: [
    ...fixtureContent.activities,
    {
      id: 'activity.wait',
      label: 'Wait',
      minTicks: 20,
      maxTicks: 30,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: -400,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'join_party' },
    },
    {
      id: 'activity.away',
      label: 'Away',
      minTicks: 1,
      maxTicks: 1,
      baseScore: 0,
      workPriorityScore: 0,
      injuredScore: 0,
      relief: {},
      needsCompany: false,
      allowsCompany: false,
      effect: { id: 'be_away' },
    },
  ],
  items: [...fixtureContent.items, { id: 'item.bone', label: 'Bone' }],
  traits: [
    ...fixtureContent.traits,
    { id: 'trait.bold', label: 'Bold', activityScores: { 'activity.wait': 5000 }, warmth: 0 },
  ],
  dungeons: [
    {
      id: 'dungeon.pit',
      label: 'Pit',
      dangerRating: 20,
      maxPressure: 10,
      pressureRiseTicks: 50,
      pressureRelief: 4,
      travelTicks: 5,
      minDelveTicks: 10,
      maxDelveTicks: 15,
      lootTable: [
        { itemId: 'item.bone', minQty: 1, maxQty: 3, weight: 2 },
        { itemId: 'item.turnip', minQty: 2, maxQty: 2, weight: 1 },
      ],
    },
  ],
};

/** Four people of the cast and four strangers. */
export const options = { seed: 20270101, population: 8, content: fixtureContent as ContentPack };

export function runTicks(simulation: Simulation, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    simulation.advance(MS_PER_TICK);
  }
}
