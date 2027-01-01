import { describe, expect, it } from 'vitest';
import { type ActivityDef, content, type ItemDef, validateContent } from '../src/index.ts';

const valid: ActivityDef = {
  id: 'activity.test',
  label: 'Test',
  minTicks: 1,
  maxTicks: 2,
  weight: 1,
  workPriorityWeight: 0,
};

const turnip: ItemDef = { id: 'item.turnip', label: 'Turnip' };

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
    expect(validateContent({ activities, items: [] }).join('\n')).toContain(message);
  });

  it.each<[string, ItemDef[], string]>([
    ['duplicate item IDs', [turnip, turnip], 'item.turnip: duplicate ID'],
    ['malformed item IDs', [{ ...turnip, id: 'item.Bad Id' }], '"item.lower_snake_case"'],
    ['an empty item label', [{ ...turnip, label: ' ' }], 'item.turnip: label is empty'],
  ])('rejects %s', (_, items, message) => {
    expect(validateContent({ activities: [valid], items }).join('\n')).toContain(message);
  });
});
