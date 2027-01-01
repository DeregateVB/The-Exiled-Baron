import { content } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { blocked, createFormatter, importRejected, worldStarted } from '../src/ui/format.ts';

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
