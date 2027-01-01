import { content } from '@exiled-baron/content';
import type { ExpeditionReport } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { BountySnapshot } from '../src/protocol.ts';
import { blocked, createFormatter, importRejected, worldStarted } from '../src/ui/format.ts';
import { bountyStatus } from '../src/ui/guild-text.ts';

const format = createFormatter(content, 10, (id) => (id === 3 ? 'Wat' : null));

describe('desk text', () => {
  it.each([
    [0, '0:00'],
    [9, '0:00'],
    [10, '0:01'],
    [754, '1:15'],
    [36_610, '1:01:01'],
  ])('shows tick %i as %s of game time', (tick, text) => {
    expect(format.gameTime(tick)).toBe(text);
  });

  it('uses content labels, and the ID if content has none', () => {
    expect(format.activity('activity.eat')).toBe('Eating');
    expect(format.activity('activity.gone')).toBe('activity.gone');
    expect(format.activity(null)).toBe('Arriving');
  });

  it('uses names, and the number of people who have none', () => {
    expect(format.person(3)).toBe('Wat');
    expect(format.person(11)).toBe('Person 11');
  });

  it('names jobs, and leaves people without one blank', () => {
    expect(format.job('job.steward')).toBe('Steward');
    expect(format.job('job.gone')).toBe('job.gone');
    expect(format.job(null)).toBe('');
  });

  it.each([
    [
      { type: 'activityChanged', tick: 754, personId: 3, from: 'activity.work', to: 'activity.eat' },
      '1:15 Wat: Eating (was Working)',
    ],
    [
      { type: 'commandApplied', tick: 20, command: { type: 'setWorkPriority', value: 80 } },
      '0:02 Work priority is now 80',
    ],
    [
      {
        type: 'commandApplied',
        tick: 20,
        command: {
          type: 'appoint',
          personId: 3,
          jobId: 'job.guard',
          mandateScope: 'self',
          budgetCap: 0,
          riskTolerance: 1,
        },
      },
      '0:02 You appointed Wat as Guard',
    ],
    [
      { type: 'commandApplied', tick: 20, command: { type: 'dismiss', personId: 3 } },
      '0:02 You dismissed Wat',
    ],
    [
      {
        type: 'commandApplied',
        tick: 20,
        command: { type: 'postBounty', dungeonId: 'dungeon.thornwald_cellar', reward: 20, minPartySize: 2 },
      },
      '0:02 You posted a bounty of 20 coins for Thornwald Cellar',
    ],
    [
      { type: 'commandApplied', tick: 20, command: { type: 'cancelBounty', bountyId: 4 } },
      '0:02 You cancelled bounty 4',
    ],
    [
      {
        type: 'commandRejected',
        command: { type: 'cancelBounty', bountyId: 4 },
        reason: 'bounty_active',
      },
      'Order refused: a party is already away for that bounty',
    ],
    [
      { type: 'commandRejected', command: { type: 'dismiss', personId: 3 }, reason: 'no_office' },
      'Order refused: they hold no job',
    ],
    [
      { type: 'commandRejected', command: { type: 'setWorkPriority', value: 101 }, reason: 'invalid_command' },
      'Order refused: a value is missing or out of range',
    ],
  ] as const)('describes %o', (event, text) => {
    expect(format.event(event)).toBe(text);
  });
});

describe('expedition news', () => {
  const trip = { bountyId: 1, dungeonId: 'dungeon.thornwald_cellar', tick: 754 } as const;
  const home = { type: 'returned', ...trip, partyIds: [3, 11, 12], victimId: null, reward: 0, loot: {} } as const;

  it.each<[ExpeditionReport, string]>([
    [{ type: 'departed', ...trip, partyIds: [3] }, 'Wat set out for Thornwald Cellar'],
    [
      { ...home, outcome: 'success', reward: 1, loot: { 'item.rough_ore': 2, 'item.hide': 1 } },
      'Wat, Person 11 and Person 12 won at Thornwald Cellar: 1 coin earned, 1 Hide and 2 Rough ore brought home',
    ],
    [{ ...home, outcome: 'retreat', partyIds: [3, 11] }, 'Wat and Person 11 retreated from Thornwald Cellar'],
    [
      { ...home, outcome: 'injury', partyIds: [3, 11], victimId: 3 },
      'Wat and Person 11 turned back from Thornwald Cellar, and Wat is injured',
    ],
    [
      { ...home, outcome: 'injury', partyIds: [3], victimId: 3 },
      'Wat came back injured from Thornwald Cellar',
    ],
    [{ ...home, outcome: 'death', victimId: 3 }, 'Wat died at Thornwald Cellar'],
  ])('tells %o', (report, text) => {
    expect(format.event({ type: 'expedition', report })).toBe(`1:15 ${text}`);
  });

  it('lists goods, also those content no longer has, and leaves out what ran out', () => {
    expect(format.goods({ 'item.gone': 1, 'item.grain': 0, 'item.hide': 3 })).toBe('3 Hide and 1 item.gone');
    expect(format.goods({})).toBe('');
  });
});

describe('a bounty on the desk', () => {
  const bounty: BountySnapshot = {
    id: 2,
    dungeonId: 'dungeon.thornwald_cellar',
    reward: 20,
    minPartySize: 2,
    partyIds: [],
    expedition: null,
  };
  const title = 'Bounty 2, Thornwald Cellar: 20 coins in escrow.';

  it.each<[Partial<BountySnapshot>, string]>([
    [{}, 'Open for a party of 2'],
    [{ partyIds: [3] }, 'Open for a party of 2, Wat waiting'],
    [
      { partyIds: [3, 11], expedition: { phase: 'travel', ticksRemaining: 70 } },
      'Wat and Person 11 on the way, there in 0:07',
    ],
    [
      { partyIds: [3, 11], expedition: { phase: 'delve', ticksRemaining: 700 } },
      'Wat and Person 11 inside, back in 1:10',
    ],
  ])('with %o', (part, text) => {
    expect(bountyStatus({ ...bounty, ...part }, format)).toBe(`${title} ${text}`);
  });
});

describe('saves text', () => {
  const skipped = [{ key: 'backup-7', reason: 'checksum-mismatch' }] as const;

  it('says when the last backup was made, or why there is none', () => {
    expect(format.saving({ state: 'saved', tick: 754 })).toBe('Backed up at 1:15.');
    expect(format.saving({ state: 'failed', message: 'Disk full' })).toContain('failed: Disk full.');
    expect(format.saving({ state: 'unavailable', message: 'No database' })).toContain(
      'Nothing is saved during this visit: No database.',
    );
  });

  it('names the backups it had to skip', () => {
    expect(worldStarted('new', [])).toBeNull();
    expect(worldStarted('backup', [])).toContain('the newest backup');
    expect(worldStarted('backup', skipped)).toContain('an older backup');
    expect(worldStarted('backup', skipped)).toContain('backup-7 (it is damaged)');
    expect(blocked({ type: 'noLoadableBackup', skipped }).text).toContain('backup-7 (it is damaged)');
  });

  it('says why a file was not imported', () => {
    expect(importRejected('newer-version')).toBe(
      'The file was not imported: it comes from a newer version of the game.',
    );
  });
});
