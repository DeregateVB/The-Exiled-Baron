import type { BountySnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins, listNames } from './words.ts';

/** One line about a bounty. No DOM, so it can be tested anywhere. */
export function bountyStatus(
  { id, dungeonId, reward, minPartySize, partyIds, expedition }: BountySnapshot,
  format: Formatter,
): string {
  const names = listNames(partyIds.map(format.person));
  const title = `Bounty ${id}, ${format.dungeon(dungeonId)}: ${coins(reward)} in escrow.`;
  if (expedition) {
    const time = format.gameTime(expedition.ticksRemaining);
    return expedition.phase === 'travel'
      ? `${title} ${names} on the way, there in ${time}`
      : `${title} ${names} inside, back in ${time}`;
  }
  const wanted = `Open for a party of ${minPartySize}`;
  return partyIds.length === 0
    ? `${title} ${wanted}`
    : `${title} ${wanted}, ${names} waiting`;
}
