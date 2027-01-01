import { content } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { createFormatter } from '../src/ui/format.ts';

const format = createFormatter(content, 10);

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

  it.each([
    [
      { type: 'activityChanged', tick: 754, personId: 3, from: 'activity.work', to: 'activity.eat' },
      '1:15 Person 3: Eating (was Working)',
    ],
    [
      { type: 'commandApplied', tick: 20, command: { type: 'setWorkPriority', value: 80 } },
      '0:02 Work priority is now 80',
    ],
    [
      { type: 'commandRejected', command: { type: 'setWorkPriority', value: 101 }, reason: 'Too high' },
      'Order refused: Too high',
    ],
  ] as const)('describes %o', (event, text) => {
    expect(format.event(event)).toBe(text);
  });
});
