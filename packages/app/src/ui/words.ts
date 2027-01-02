import type { ContentPack } from '@exiled-baron/content';

/** Small pieces of text that several parts of the desk share. */

export function coins(amount: number): string {
  return `${amount} ${amount === 1 ? 'coin' : 'coins'}`;
}

/** "A", "A and B", "A, B and C". */
export function listNames(names: readonly string[]): string {
  const last = names.at(-1) ?? '';
  return names.length < 2 ? last : `${names.slice(0, -1).join(', ')} and ${last}`;
}

/** What someone with this value in a skill is called. */
export function rankLabel({ ranks }: Pick<ContentPack, 'ranks'>, value: number): string {
  return ranks.findLast(({ minValue }) => minValue <= value)?.label ?? '';
}
