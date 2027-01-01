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
  purse: 1,
  appointment: foreman,
  patrons: [steward],
  appointeeIds: [3, 4],
};
const row = { id: 2, name: 'Berta', activityId: 'activity.chat', jobId: 'job.foreman' } as const;

describe('inspector text', () => {
  it('describes a person in full', () => {
    expect(describePerson(berta, row)).toEqual({
      name: 'Berta',
      activity: 'Chatting with Hob',
      reasons: ['+255 Need: Company', '\u2212100 Trait: Gruff'],
      needs: ['Company: 50%', 'Food: 100%', 'Rest: 0%'],
      character: ['Traits: Gruff, Hardworking', 'Routine: Village day'],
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
      purse: 0,
      appointment: null,
      patrons: [],
      appointeeIds: [],
    };
    expect(describePerson(blank, { id: 11, name: null, activityId: null, jobId: null })).toEqual({
      name: 'Person 11',
      activity: 'Arriving',
      reasons: ['No reasons recorded before the next decision'],
      needs: ['Company: 0%', 'Food: 0%', 'Rest: 0%'],
      character: ['Traits: none', 'Routine: none'],
      office: ['Holds no role'],
      relationships: ['Has not got to know anyone yet'],
      memories: ['Nothing worth remembering yet'],
    });
  });

  it.each<[Partial<Reason>, string]>([
    [{ code: 'base' }, '+5 Always an option'],
    [{ code: 'company', personId: 8 }, '+5 Likes Hob'],
    [{ code: 'company', personId: 8, points: -5 }, '\u22125 Does not like Hob'],
    [{ code: 'duty', contentId: 'job.guard' }, '+5 Duty as Guard'],
    [{ code: 'loyalty' }, '+5 Little loyalty to you'],
    [{ code: 'loyalty', personId: 1, points: -5 }, '\u22125 Loyal to Osric'],
    [{ code: 'mandate' }, '+5 Bold mandate'],
    [{ code: 'mandate', points: -5 }, '\u22125 Cautious mandate'],
    [{ code: 'recent_caught', points: -5 }, '\u22125 Was caught skimming recently'],
    [{ code: 'recent_quarrel', personId: 8 }, '+5 Quarrelled with Hob recently'],
    [{ code: 'recent_talk', personId: 8 }, '+5 Talked with Hob recently'],
    [{ code: 'routine', contentId: 'routine.night_watch' }, '+5 Routine: Night watch'],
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
    [{ code: 'skimmed', personId: 1 }, 'Skimmed coins from Osric'],
    [{ code: 'unpaid', personId: 1 }, 'Got no wage from Osric'],
  ])('remembers %o in words', (part, text) => {
    const memory = { tick: 0, code: 'appointed', personId: null, ...part } as Memory;
    expect(describePerson({ ...berta, memories: [memory] }, row).memories).toEqual([`0:00 ${text}`]);
  });
});
