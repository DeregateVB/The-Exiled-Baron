import type { ContentPack } from './types.ts';

/** Returns every problem found; an empty list means the pack is valid. */
export function validateContent(pack: ContentPack): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  const checkEntry = (type: string, { id, label }: { id: string; label: string }): void => {
    if (!new RegExp(`^${type}\\.[a-z][a-z0-9_]*$`).test(id)) {
      problems.push(`${id}: ID must look like "${type}.lower_snake_case"`);
    }
    if (seen.has(id)) {
      problems.push(`${id}: duplicate ID`);
    }
    seen.add(id);
    if (label.trim() === '') {
      problems.push(`${id}: label is empty`);
    }
  };

  if (!pack.activities.some((activity) => activity.weight > 0)) {
    problems.push('activities: at least one activity needs a weight above 0');
  }

  for (const activity of pack.activities) {
    const { id } = activity;
    checkEntry('activity', activity);

    const minimums = { minTicks: 1, maxTicks: 1, weight: 0, workPriorityWeight: 0 } as const;
    for (const field of Object.keys(minimums) as (keyof typeof minimums)[]) {
      const value = activity[field];
      if (!Number.isSafeInteger(value) || value < minimums[field]) {
        problems.push(`${id}: ${field} must be an integer of at least ${minimums[field]}`);
      }
    }
    if (activity.maxTicks < activity.minTicks) {
      problems.push(`${id}: maxTicks is below minTicks`);
    }
  }

  for (const item of pack.items) {
    checkEntry('item', item);
  }

  return problems;
}
