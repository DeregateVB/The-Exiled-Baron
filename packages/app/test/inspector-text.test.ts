import { content } from '@exiled-baron/content';
import type { Memory, Reason } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { PersonDetail } from '../src/protocol.ts';
import { createFormatter } from '../src/ui/format.ts';
import { createInspectorText } from '../src/ui/inspector-text.ts';

const format = createFormatter(content, 10, (id) => content.cast[id - 1]?.name ?? null);
const describePerson = createInspectorText(content, format);

const steward = {
  personId: 1,
  jobId: 'job.steward',
  appointedById: null,
  appointmentDepth: 0,
  mandateScope: 'village',
  budgetCap: 12,
  budgetSpent: 4,
  riskTolerance: 1,
  loyalty: 50,
  appointedAtTick: 0,
} as const;
const foreman = {
  personId: 2,
  jobId: 'job.foreman',
  appointedById: 1,
  appointmentDepth: 1,
  mandateScope: 'crew',
  budgetCap: 6,
  budgetSpent: 4,
  riskTolerance: 2,
  loyalty: 72,
  appointedAtTick: 600,
} as const;

const berta: PersonDetail = {
  id: 2,
  companionId: 8,
  needs: { 'need.company': 5050, 'need.food': 10_000, 'need.rest': 0 },
  traits: ['trait.gruff', 'trait.hardworking'],
  routineId: 'routine.village_day',
  reasons: [
    { code: 'need', contentId: 'need.company', personId: null, points: 255 },
    { code: 'trait', contentId: 'trait.gruff', personId: null, points: -100 },
  ],
  memories: [
    { tick: 600, code: 'appointed', personId: 1 },
    { tick: 754, code: 'quarrel', personId: 3 },
  ],
  relationships: [
    { personId: 3, feeling: -14 },
    { personId: 8, feeling: 20 },
  ],
  joinedTick: 0,
  level: { value: 3, xp: 12, xpCost: 30 },
  stats: { 'stat.agility': 12, 'stat.dexterity': 14, 'stat.luck': 9, 'stat.strength': 18, 'stat.vitality': 15 },
  skills: { 'skill.blade': 31, 'skill.carpentry': 84, 'skill.tanning': 84 },
  derivedStats: { 'stat.bargaining': 7, 'stat.construction': 54, 'stat.nerve': -20, 'stat.vigilance': 0 },
  giftId: 'gift.quiet_hands',
  perkIds: ['perk.scarred_survivor', 'perk.master_builder'],
  purse: 1,
  injuredTicks: 0,
  lastRefusal: null,
  crafting: [
    { recipeId: 'recipe.forge_blade', blockedBy: 'wrong_job' },
    { recipeId: 'recipe.smelt_ingot', blockedBy: 'no_materials' },
    { recipeId: 'recipe.tan_leather', blockedBy: null },
  ],
  appointment: foreman,
  patrons: [steward],
  appointeeIds: [3, 4],
};
const row = { id: 2, name: 'Berta', alive: true, injured: false, activityId: 'activity.chat', recipeId: null, jobId: 'job.foreman' } as const;

describe('inspector text', () => {
  it('describes a person in full', () => {
    expect(describePerson(berta, row)).toEqual({
      name: 'Berta',
      activity: 'Chatting with Hob',
      rank: 'Expert in Carpentry',
      level: 'Level 3, 12 of 30 experience',
      experience: 0.4,
      stats: 'AGI 12, DEX 14, LUK 9, STR 18, VIT 15',
      abilities: [
        'Armour penetration: 0%',
        'Bargaining: 7',
        'Building speed: 54%',
        'Craft quality: 0%',
        'Critical hits: 0%',
        'Lucky escapes: 0%',
        'Eye for loot: 0%',
        'Nerve: \u221220',
        'Readiness: 0',
        'Recovery: 0%',
        'Teaching: 0%',
      ],
      skills: [
        'Carpentry: 84, Expert',
        'Tanning: 84, Expert',
        'Blade: 31, Trained',
        'Appraising: 1, Novice',
        'Scouting: 1, Novice',
        'Shield: 1, Novice',
        'Smithing: 1, Novice',
        'Stewardship: 1, Novice',
        'Survival: 1, Novice',
        'Teaching: 1, Novice',
      ],
      gifts: ['Gift: Quiet hands', 'Scar: Scarred survivor', 'Perk: Master builder'],
      reasons: ['+255 Need: Company', '\u2212100 Trait: Gruff'],
      refusal: [],
      crafting: [
        'Forging a blade: not part of their job',
        'Smelting an ingot: materials are missing',
        'Tanning leather: can start',
      ],
      needs: ['Company: 50%', 'Food: 100%', 'Rest: 0%'],
      character: ['Traits: Gruff, Hardworking', 'Routine: Village day', 'Here from the start'],
      office: [
        'You appointed Osric as Steward',
        'Osric appointed Berta as Foreman',
        'In office since 1:00, 1 step below your own appointee',
        'Mandate: their crew, bold',
        'Budget today: 4 of 6 coins spent',
        'Loyalty to Osric: 72 of 100',
        'Purse: 1 coin',
        'Has appointed Wat and Ida',
      ],
      relationships: ['Hob: friendly (+20)', 'Wat: neutral (\u221214)'],
      memories: ['1:15 Quarrel with Wat', '1:00 Appointed by Osric'],
    });
  });

  it('says so when there is nothing to tell, as right after an old save is loaded', () => {
    const blank: PersonDetail = {
      id: 11,
      companionId: null,
      needs: {},
      traits: [],
      routineId: null,
      reasons: [],
      memories: [],
      relationships: [],
      joinedTick: null,
      level: { value: 1, xp: 0, xpCost: 23 },
      stats: {},
      skills: {},
      derivedStats: {},
      giftId: null,
      perkIds: [],
      purse: 0,
      injuredTicks: 0,
      lastRefusal: null,
      crafting: [{ recipeId: 'recipe.tan_leather', blockedBy: 'wrong_job' }],
      appointment: null,
      patrons: [],
      appointeeIds: [],
    };
    expect(describePerson(blank, { id: 11, name: null, alive: true, injured: false, activityId: null, recipeId: null, jobId: null })).toMatchObject({
      name: 'Person 11',
      activity: 'Arriving',
      rank: 'Novice in Appraising',
      stats: 'AGI 1, DEX 1, LUK 1, STR 1, VIT 1',
      gifts: ['Gift: none known'],
      reasons: ['No reasons recorded before the next decision'],
      refusal: [],
      crafting: ['Their job does not include crafting'],
      needs: ['Company: 0%', 'Food: 0%', 'Rest: 0%'],
      character: ['Traits: none', 'Routine: none', 'Nobody remembers when they came'],
      office: ['Holds no role'],
      relationships: ['Has not got to know anyone yet'],
      memories: ['Nothing worth remembering yet'],
    });
  });

  it('names what someone is making', () => {
    const crafting = { ...row, activityId: 'activity.craft', recipeId: 'recipe.tan_leather' } as const;
    expect(describePerson({ ...berta, companionId: null }, crafting).activity).toBe('Crafting: Tanning leather');
  });

  it('shows injuries and why a bounty was refused', () => {
    const hurt: PersonDetail = {
      ...berta,
      companionId: null,
      injuredTicks: 1250,
      lastRefusal: {
        tick: 754,
        bountyId: 2,
        points: -410,
        chosenPoints: 580,
        reasons: [
          { code: 'reward', contentId: null, personId: null, points: 333 },
          { code: 'danger', contentId: 'dungeon.thornwald_cellar', personId: null, points: -100 },
        ],
      },
    };
    const text = describePerson(hurt, { ...row, injured: true });
    expect(text.activity).toBe('Chatting, injured for another 2:05');
    expect(text.refusal).toEqual([
      '1:15 Bounty 2 was worth \u2212410 points to them, what they did instead 580',
      '+333 Reward for their purse',
      '\u2212100 Afraid of Thornwald Cellar',
    ]);
  });

  it('shows the dead with what they remembered last', () => {
    const dead: PersonDetail = {
      ...berta,
      crafting: [],
      companionId: null,
      reasons: [],
      memories: [{ tick: 754, code: 'died', personId: null }],
      appointment: null,
      patrons: [],
      appointeeIds: [],
    };
    expect(describePerson(dead, { ...row, alive: false, activityId: null, recipeId: null, jobId: null })).toMatchObject({
      activity: 'Dead',
      reasons: ['None any more'],
      crafting: [],
      office: ['Holds no role', 'Purse: 1 coin'],
      memories: ['1:15 Died on an expedition'],
    });
  });

  it.each<[Partial<Reason>, string]>([
    [{ code: 'allegiance' }, '+5 Loyal to you'],
    [{ code: 'allegiance', personId: 1, points: -5 }, '\u22125 Little loyalty to Osric'],
    [{ code: 'demand', contentId: 'item.leather' }, '+5 The village lacks Leather'],
    [{ code: 'demand', contentId: 'item.hide', points: -5 }, '\u22125 The village has plenty of Hide'],
    [{ code: 'danger', contentId: 'dungeon.thornwald_cellar' }, '+5 Feels up to Thornwald Cellar'],
    [{ code: 'injured', points: -5 }, '\u22125 Is injured'],
    [{ code: 'recent_ally_death', personId: 8, points: -5 }, '\u22125 Mourns Hob'],
    [{ code: 'recent_ally_injury', personId: 8, points: -5 }, '\u22125 Saw Hob come home injured'],
    [{ code: 'recent_injury', points: -5 }, '\u22125 Was injured recently'],
    [{ code: 'recent_no_party', points: -5 }, '\u22125 Waited in vain for a party recently'],
    [{ code: 'recent_retreat', points: -5 }, '\u22125 Had to retreat recently'],
    [{ code: 'recent_win' }, '+5 Won an expedition recently'],
    [{ code: 'base' }, '+5 Always an option'],
    [{ code: 'company', personId: 8 }, '+5 Likes Hob'],
    [{ code: 'company', personId: 8, points: -5 }, '\u22125 Does not like Hob'],
    [{ code: 'duty', contentId: 'job.guard' }, '+5 Duty as Guard'],
    [{ code: 'loyalty' }, '+5 Little loyalty to you'],
    [{ code: 'loyalty', personId: 1, points: -5 }, '\u22125 Loyal to Osric'],
    [{ code: 'margin', contentId: 'recipe.tan_leather' }, '+5 Tanning leather adds value at today\u2019s prices'],
    [{ code: 'margin', contentId: 'recipe.gone', points: -5 }, '\u22125 recipe.gone loses value at today\u2019s prices'],
    [{ code: 'mandate' }, '+5 Bold mandate'],
    [{ code: 'mandate', points: -5 }, '\u22125 Cautious mandate'],
    [{ code: 'recent_caught', points: -5 }, '\u22125 Was caught skimming recently'],
    [{ code: 'recent_quarrel', personId: 8 }, '+5 Quarrelled with Hob recently'],
    [{ code: 'recent_talk', personId: 8 }, '+5 Talked with Hob recently'],
    [{ code: 'routine', contentId: 'routine.night_watch' }, '+5 Routine: Night watch'],
    [{ code: 'supply', contentId: 'item.hide' }, '+5 There is plenty of Hide to use'],
    [{ code: 'supply', contentId: 'item.hide', points: -5 }, '\u22125 There is little Hide to use'],
    [{ code: 'place', contentId: 'building.dismantle_yard' }, '+5 Dismantle Yard makes it appealing'],
    [{ code: 'work_priority' }, '+5 Your work priority'],
    [{ code: 'trait', contentId: 'trait.gone' }, '+5 Trait: trait.gone'],
  ])('puts %o into words', (part, text) => {
    const reason = { code: 'base', contentId: null, personId: null, points: 5, ...part } as Reason;
    expect(describePerson({ ...berta, reasons: [reason] }, row).reasons).toEqual([text]);
  });

  it.each<[Partial<Memory>, string]>([
    [{ code: 'caught_skimming' }, 'Caught skimming by you'],
    [{ code: 'dismissed' }, 'Dismissed by you'],
    [{ code: 'patron_lost', personId: 1 }, 'Osric lost their job and is no longer their patron'],
    [{ code: 'role_ended', personId: 1 }, 'Their job no longer exists'],
    [{ code: 'ally_died', personId: 8 }, 'Lost Hob on an expedition'],
    [{ code: 'expedition_retreated' }, 'Retreated from an expedition'],
    [{ code: 'expedition_won' }, 'Won an expedition'],
    [{ code: 'friend_injured', personId: 8 }, 'Hob was injured on an expedition'],
    [{ code: 'injured' }, 'Was injured on an expedition'],
    [{ code: 'materials_gone' }, 'Ran out of materials at the last moment'],
    [{ code: 'party_not_formed' }, 'Volunteered, but no party formed'],
    [{ code: 'patron_died', personId: 1 }, 'Osric died and is no longer their patron'],
    [{ code: 'skimmed', personId: 1 }, 'Skimmed coins from Osric'],
    [{ code: 'unpaid', personId: 1 }, 'Got no wage from Osric'],
  ])('remembers %o in words', (part, text) => {
    const memory = { tick: 0, code: 'appointed', personId: null, ...part } as Memory;
    expect(describePerson({ ...berta, memories: [memory] }, row).memories).toEqual([`0:00 ${text}`]);
  });
});
