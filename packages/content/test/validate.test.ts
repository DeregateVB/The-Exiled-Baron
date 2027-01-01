import { describe, expect, it } from 'vitest';
import { type ActivityDef, content, validateContent } from '../src/index.ts';

const valid: ActivityDef = {
  id: 'activity.test',
  label: 'Test',
  minTicks: 1,
  maxTicks: 2,
  weight: 1,
  workPriorityWeight: 0,
};

describe('content validation', () => {
  it('accepts the shipped content', () => {
    expect(validateContent(content)).toEqual([]);
  });

  it.each<[string, ActivityDef[], string]>([
    ['duplicate IDs', [valid, valid], 'duplicate ID'],
    ['malformed IDs', [{ ...valid, id: 'activity.Bad Id' }], 'lower_snake_case'],
    ['an empty label', [{ ...valid, label: ' ' }], 'label is empty'],
    ['fractional numbers', [{ ...valid, weight: 1.5 }], 'weight must be an integer'],
    ['zero durations', [{ ...valid, minTicks: 0 }], 'minTicks must be an integer of at least 1'],
    ['reversed durations', [{ ...valid, minTicks: 3 }], 'maxTicks is below minTicks'],
    ['no selectable activity', [], 'at least one activity'],
  ])('rejects %s', (_, activities, message) => {
    expect(validateContent({ activities }).join('\n')).toContain(message);
  });
});
