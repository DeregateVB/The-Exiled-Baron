import { content } from '@exiled-baron/content';
import type { Milestone } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { DepartedPerson } from '../src/protocol.ts';
import { createChronicleText, TOPICS } from '../src/ui/chronicle-text.ts';
import { createFormatter } from '../src/ui/format.ts';

const format = createFormatter(content, 10, (id) => (id === 3 ? 'Wat' : null));
const text = createChronicleText(content, format);

describe('the chronicle', () => {
  it.each<[Partial<Milestone> & Pick<Milestone, 'code'>, string, string]>([
    [{ code: 'building_completed', contentId: 'building.well', value: 7 }, 'village', 'Well finished on plot 7'],
    [{ code: 'building_ruined', contentId: 'building.tavern', value: 7 }, 'village', "Wayfarer's Tavern on plot 7 fell into ruin for lack of upkeep"],
    [{ code: 'building_upgraded', contentId: 'building.tavern', value: 2 }, 'village', "Wayfarer's Tavern reached level 2"],
    [{ code: 'module_installed', contentId: 'module.cell_bars', value: 7 }, 'village', 'Iron Holding Cell installed on plot 7'],
    [{ code: 'module_removed', contentId: 'module.cell_bars', value: 7 }, 'village', 'Iron Holding Cell taken out on plot 7'],
    [{ code: 'works_stopped', personId: 3, contentId: 'building.tavern', value: 7 }, 'village', "Works on Wayfarer's Tavern on plot 7 stopped when Wat was no longer in charge"],
    [
      { code: 'caravan_big_trade', personId: 3, value: 80 },
      'village',
      'Wat made a big trade with the caravan: 80 coins changed hands',
    ],
    [
      { code: 'caravan_big_trade', value: 80 },
      'village',
      'The village made a big trade with the caravan: 80 coins changed hands',
    ],
    [{ code: 'expedition_death', personId: 3, contentId: 'dungeon.thornwald_cellar' }, 'guild', 'Wat died at Thornwald Cellar'],
    [
      { code: 'expedition_escape', personId: 3, contentId: 'dungeon.thornwald_cellar' },
      'guild',
      'Wat escaped death at Thornwald Cellar',
    ],
    [
      { code: 'expedition_major_win', personId: 3, contentId: 'dungeon.thornwald_cellar', value: 21 },
      'guild',
      'The party of Wat won at Thornwald Cellar with a chance of only 21%',
    ],
    [{ code: 'gift_revealed', personId: 3, contentId: 'gift.iron_gut' }, 'people', 'Wat turned out to have a gift: Iron gut'],
    [{ code: 'perk_earned', personId: 3, contentId: 'perk.rat_slayer' }, 'people', 'Wat earned a perk: Rat slayer'],
    [{ code: 'perk_earned', personId: 3, contentId: 'perk.survived_the_tide' }, 'people', 'Wat bears a scar: Survived the tide'],
    [{ code: 'perk_earned', personId: 9, contentId: 'perk.gone' }, 'people', 'Person 9 earned a perk: perk.gone'],
    [{ code: 'person_archived', personId: 3, value: 1 }, 'people', 'Wat was laid to rest and left 1 coin to the treasury'],
    [{ code: 'person_archived', personId: 3 }, 'people', 'Wat was laid to rest'],
    [{ code: 'tier_changed', contentId: 'tier.village', value: 1 }, 'village', 'The settlement grew into: Village'],
    [{ code: 'tier_changed', contentId: 'tier.hamlet', value: -1 }, 'village', 'The settlement fell back to: Hamlet'],
    [{ code: 'tier_reached', personId: 3, contentId: 'skill.smithing', value: 80 }, 'people', 'Wat became Expert in Smithing'],
  ])('puts %o into words', (part, topic, words) => {
    const entry: Milestone = { tick: 754, personId: null, contentId: null, value: 0, ...part };
    expect(text.milestone(entry)).toBe(`1:15 ${words}`);
    expect(TOPICS[entry.code]).toBe(topic);
  });

  it('calls an omen by its name', () => {
    const omen = content.events.find(({ effect }) => effect.id === 'raise_pressure');
    const entry: Milestone = { tick: 0, code: 'rare_omen', personId: null, contentId: omen?.id ?? null, value: 30 };
    expect(text.milestone(entry)).toBe(`0:00 ${omen?.label}: danger rose by 30`);
  });

  it('sums up those who are gone', () => {
    const wat: DepartedPerson = {
      id: 3,
      name: 'Wat',
      joinedTick: 0,
      diedTick: 754,
      cause: 'expedition',
      lastJobId: 'job.guard',
      bestSkillId: 'skill.shield',
      bestSkillValue: 34,
      perkIds: ['perk.rat_slayer', 'perk.scarred_survivor'],
      estate: 20,
    };
    expect(text.departed(wat)).toBe(
      'Wat, Guard. Here from the start. Died on an expedition at 1:15. Trained in Shield (34). Rat slayer, Scarred survivor.',
    );
    const stranger = { ...wat, id: 11, joinedTick: null, lastJobId: null, bestSkillId: null, perkIds: [] };
    expect(text.departed(stranger)).toBe('Person 11. Died on an expedition at 1:15.');
    expect(text.departed({ ...stranger, joinedTick: 600 })).toContain('Came at 1:00.');
  });
});
