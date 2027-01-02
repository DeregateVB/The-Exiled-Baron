import type { ContentPack } from '@exiled-baron/content';
import type { Milestone, MilestoneCode } from '@exiled-baron/sim';
import type { DepartedPerson } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins, rankLabel } from './words.ts';

/** What the player can narrow the chronicle down to. */
export type Topic = 'people' | 'guild' | 'village';

export const TOPICS: Readonly<Record<MilestoneCode, Topic>> = {
  building_completed: 'village',
  building_ruined: 'village',
  building_upgraded: 'village',
  caravan_big_trade: 'village',
  expedition_death: 'guild',
  expedition_escape: 'guild',
  expedition_major_win: 'guild',
  gift_revealed: 'people',
  module_installed: 'village',
  module_removed: 'village',
  perk_earned: 'people',
  person_archived: 'people',
  rare_omen: 'village',
  tier_changed: 'village',
  tier_reached: 'people',
  works_stopped: 'village',
};

export interface ChronicleText {
  milestone(entry: Milestone): string;
  departed(person: DepartedPerson): string;
}

/** Words for what happened long ago. No DOM, so it can be tested anywhere. */
export function createChronicleText(content: ContentPack, format: Formatter): ChronicleText {
  const labels = new Map<string, string>(
    [
      ...content.buildings,
      ...content.dungeons,
      ...content.events,
      ...content.gifts,
      ...content.modules,
      ...content.perks,
      ...content.skills,
      ...content.tiers,
    ].map(({ id, label }) => [id, label]),
  );
  // Content may have changed since; then the ID still says something.
  const label = (id: string | null): string => (id === null ? 'unknown' : (labels.get(id) ?? id));
  const perkKind = new Map(content.perks.map(({ id, kind }) => [id as string, kind]));

  const describe = ({ code, personId, contentId, value }: Milestone): string => {
    const person = personId === null ? 'Someone' : format.person(personId);
    const what = label(contentId);
    switch (code) {
      case 'building_completed':
        return `${what} finished on plot ${value}`;
      case 'building_ruined':
        return `${what} on plot ${value} fell into ruin for lack of upkeep`;
      case 'building_upgraded':
        return `${what} reached level ${value}`;
      case 'caravan_big_trade':
        return `${personId === null ? 'The village' : person} made a big trade with the caravan: ${coins(value)} changed hands`;
      case 'expedition_death':
        return `${person} died at ${what}`;
      case 'expedition_escape':
        return `${person} escaped death at ${what}`;
      case 'expedition_major_win':
        return `The party of ${person} won at ${what} with a chance of only ${value}%`;
      case 'gift_revealed':
        return `${person} turned out to have a gift: ${what}`;
      case 'module_installed':
        return `${what} installed on plot ${value}`;
      case 'module_removed':
        return `${what} taken out on plot ${value}`;
      case 'perk_earned':
        return perkKind.get(contentId ?? '') === 'scar'
          ? `${person} bears a scar: ${what}`
          : `${person} earned a perk: ${what}`;
      case 'person_archived':
        return value > 0
          ? `${person} was laid to rest and left ${coins(value)} to the treasury`
          : `${person} was laid to rest`;
      case 'rare_omen':
        return `${what}: danger rose by ${value}`;
      case 'tier_changed':
        return `The settlement ${value > 0 ? 'grew into' : 'fell back to'}: ${what}`;
      case 'tier_reached':
        return `${person} became ${rankLabel(content, value)} in ${what}`;
      case 'works_stopped':
        return `Works on ${what} on plot ${value} stopped when ${person} was no longer in charge`;
    }
  };

  return {
    milestone: (entry) => `${format.gameTime(entry.tick)} ${describe(entry)}`,
    departed({ id, joinedTick, diedTick, lastJobId, bestSkillId, bestSkillValue, perkIds }) {
      const job = lastJobId === null ? '' : `, ${format.job(lastJobId)}`;
      const came =
        joinedTick === null ? '' : joinedTick === 0 ? 'Here from the start. ' : `Came at ${format.gameTime(joinedTick)}. `;
      const best =
        bestSkillId === null
          ? ''
          : ` ${rankLabel(content, bestSkillValue)} in ${label(bestSkillId)} (${bestSkillValue}).`;
      const perks = perkIds.length === 0 ? '' : ` ${perkIds.map(label).join(', ')}.`;
      return `${format.person(id)}${job}. ${came}Died on an expedition at ${format.gameTime(diedTick)}.${best}${perks}`;
    },
  };
}
