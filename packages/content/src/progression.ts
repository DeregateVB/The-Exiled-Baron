import type {
  DerivedStatDef,
  GiftDef,
  PerkDef,
  ProgressionDef,
  RankDef,
  SkillDef,
  StatDef,
} from './types.ts';

export const stats: readonly StatDef[] = [
  { id: 'stat.agility', label: 'Agility', short: 'AGI' },
  { id: 'stat.dexterity', label: 'Dexterity', short: 'DEX' },
  { id: 'stat.luck', label: 'Luck', short: 'LUK' },
  { id: 'stat.strength', label: 'Strength', short: 'STR' },
  { id: 'stat.vitality', label: 'Vitality', short: 'VIT' },
];

/** Worked out whenever they are needed, and never saved. */
export const derivedStats: readonly DerivedStatDef[] = [
  {
    id: 'stat.armour_pen',
    label: 'Armour penetration',
    unit: '%',
    base: 0,
    sources: { 'stat.strength': 1, 'skill.blade': 1 },
    percent: 10,
  },
  {
    id: 'stat.bargaining',
    label: 'Bargaining',
    unit: '',
    base: 0,
    sources: { 'skill.appraising': 3, 'skill.stewardship': 1 },
    percent: 20,
  },
  {
    id: 'stat.construction',
    label: 'Building speed',
    unit: '%',
    base: 0,
    sources: { 'skill.carpentry': 3, 'stat.strength': 1 },
    percent: 20,
  },
  {
    id: 'stat.craft_quality',
    label: 'Craft quality',
    unit: '%',
    base: 0,
    sources: { 'stat.dexterity': 1 },
    percent: 10,
  },
  {
    id: 'stat.crit',
    label: 'Critical hits',
    unit: '%',
    base: 0,
    sources: { 'stat.dexterity': 1, 'stat.luck': 1 },
    percent: 10,
  },
  {
    id: 'stat.escape',
    label: 'Lucky escapes',
    unit: '%',
    base: 0,
    sources: { 'stat.agility': 1, 'stat.luck': 1, 'skill.survival': 1 },
    percent: 10,
  },
  {
    id: 'stat.loot',
    label: 'Eye for loot',
    unit: '%',
    base: 0,
    sources: { 'stat.luck': 1, 'skill.scouting': 1 },
    percent: 20,
  },
  // The next three come from traits, gifts and perks alone.
  { id: 'stat.loyalty', label: 'Devotion', unit: '', base: 0, sources: {}, percent: 0 },
  { id: 'stat.nerve', label: 'Nerve', unit: '', base: 0, sources: {}, percent: 0 },
  { id: 'stat.vigilance', label: 'Vigilance', unit: '', base: 0, sources: {}, percent: 0 },
  {
    id: 'stat.readiness',
    label: 'Readiness',
    unit: '',
    base: 0,
    // What these add up to multiplies what the job brings, along the power curve.
    sources: {
      'skill.blade': 2,
      'skill.shield': 2,
      'skill.scouting': 1,
      'skill.survival': 1,
      'stat.agility': 1,
      'stat.strength': 1,
      'stat.vitality': 1,
    },
    percent: 0,
  },
  {
    id: 'stat.recovery',
    label: 'Recovery',
    unit: '%',
    base: 0,
    sources: { 'stat.vitality': 1 },
    percent: 20,
  },
  {
    id: 'stat.teaching',
    label: 'Teaching',
    unit: '%',
    base: 25,
    sources: { 'skill.teaching': 1 },
    percent: 50,
  },
];

export const skills: readonly SkillDef[] = [
  { id: 'skill.appraising', label: 'Appraising' },
  { id: 'skill.blade', label: 'Blade' },
  { id: 'skill.carpentry', label: 'Carpentry' },
  { id: 'skill.scouting', label: 'Scouting' },
  { id: 'skill.shield', label: 'Shield' },
  { id: 'skill.smithing', label: 'Smithing' },
  { id: 'skill.stewardship', label: 'Stewardship' },
  { id: 'skill.survival', label: 'Survival' },
  { id: 'skill.tanning', label: 'Tanning' },
  { id: 'skill.teaching', label: 'Teaching' },
];

/** From the lowest to the highest. Not to be confused with the tiers of the settlement. */
export const ranks: readonly RankDef[] = [
  { id: 'rank.novice', label: 'Novice', minValue: 1, alwaysNews: false },
  { id: 'rank.trained', label: 'Trained', minValue: 30, alwaysNews: false },
  { id: 'rank.expert', label: 'Expert', minValue: 80, alwaysNews: false },
  { id: 'rank.master', label: 'Master', minValue: 150, alwaysNews: true },
  { id: 'rank.hero', label: 'Hero', minValue: 300, alwaysNews: true },
  { id: 'rank.mythic', label: 'Mythic', minValue: 500, alwaysNews: true },
  { id: 'rank.transcendent', label: 'Transcendent', minValue: 750, alwaysNews: true },
];

/** Born with, and hidden until something brings them out. */
export const gifts: readonly GiftDef[] = [
  {
    id: 'gift.beast_tongue',
    label: 'Beast tongue',
    reveal: { deed: 'deed.expeditions', count: 2 },
    effects: [
      { id: 'modify_stat', statId: 'skill.scouting', mode: 'flat', value: 15, when: null },
      // Poachers find less when the animals give them away.
      { id: 'modify_stat', statId: 'stat.vigilance', mode: 'flat', value: 2, when: null },
    ],
  },
  {
    id: 'gift.golden_eye',
    label: 'Golden eye',
    reveal: { deed: 'deed.trades', count: 3 },
    effects: [
      { id: 'modify_stat', statId: 'stat.bargaining', mode: 'flat', value: 15, when: null },
      { id: 'modify_stat', statId: 'stat.loot', mode: 'flat', value: 25, when: null },
    ],
  },
  {
    id: 'gift.iron_gut',
    label: 'Iron gut',
    reveal: { deed: 'deed.recoveries', count: 1 },
    effects: [{ id: 'modify_stat', statId: 'stat.recovery', mode: 'flat', value: 60, when: null }],
  },
  {
    id: 'gift.prodigy_spark',
    label: 'Prodigy spark',
    reveal: { deed: 'deed.shifts', count: 20 },
    effects: [
      { id: 'skill_gain', percent: 60, belowValue: 80 },
      { id: 'modify_ceiling', points: 120 },
      // Others envy them.
      { id: 'peer_feeling', points: -2 },
    ],
  },
  {
    id: 'gift.quiet_hands',
    label: 'Quiet hands',
    reveal: { deed: 'deed.crafts', count: 3 },
    effects: [
      { id: 'modify_stat', statId: 'stat.dexterity', mode: 'flat', value: 10, when: null },
      { id: 'modify_stat', statId: 'stat.craft_quality', mode: 'flat', value: 15, when: null },
    ],
  },
  {
    id: 'gift.second_heartbeat',
    label: 'Second heartbeat',
    // Only the day it saves them shows it.
    reveal: null,
    effects: [{ id: 'on_fatal', cooldownTicks: 48_000 }],
  },
];

/** Earned, and kept for life. */
export const perks: readonly PerkDef[] = [
  {
    id: 'perk.friend_avenger',
    label: 'Friend avenger',
    kind: 'perk',
    unlock: { deed: 'deed.ally_losses', count: 1 },
    effects: [
      { id: 'modify_stat', statId: 'stat.readiness', mode: 'pct', value: 30, when: { id: 'ally_harmed', ticks: 4800 } },
      { id: 'modify_stat', statId: 'stat.nerve', mode: 'flat', value: 150, when: { id: 'ally_harmed', ticks: 4800 } },
    ],
  },
  {
    id: 'perk.guild_veteran',
    label: 'Guild veteran',
    kind: 'perk',
    unlock: { deed: 'deed.expeditions', count: 10 },
    effects: [
      { id: 'modify_stat', statId: 'stat.loyalty', mode: 'flat', value: 10, when: null },
      { id: 'modify_stat', statId: 'stat.nerve', mode: 'flat', value: 30, when: null },
    ],
  },
  {
    id: 'perk.master_builder',
    label: 'Master builder',
    kind: 'perk',
    unlock: { deed: 'deed.builds', count: 4 },
    effects: [{ id: 'modify_stat', statId: 'stat.construction', mode: 'flat', value: 25, when: null }],
  },
  {
    id: 'perk.rat_slayer',
    label: 'Rat slayer',
    kind: 'perk',
    unlock: { deed: 'dungeon.thornwald_cellar', count: 3 },
    effects: [
      {
        id: 'modify_stat',
        statId: 'stat.readiness',
        mode: 'pct',
        value: 15,
        when: { id: 'in_dungeon', dungeonId: 'dungeon.thornwald_cellar' },
      },
    ],
  },
  {
    id: 'perk.scarred_survivor',
    label: 'Scarred survivor',
    kind: 'scar',
    unlock: { deed: 'deed.recoveries', count: 1 },
    effects: [
      { id: 'modify_stat', statId: 'stat.vitality', mode: 'flat', value: 5, when: null },
      { id: 'modify_stat', statId: 'stat.nerve', mode: 'flat', value: 40, when: null },
    ],
  },
  {
    id: 'perk.shrewd_dealer',
    label: 'Shrewd dealer',
    kind: 'perk',
    unlock: { deed: 'deed.trades', count: 15 },
    effects: [{ id: 'modify_stat', statId: 'stat.bargaining', mode: 'flat', value: 10, when: null }],
  },
  {
    id: 'perk.survived_the_tide',
    label: 'Survived the tide',
    kind: 'scar',
    unlock: { deed: 'deed.tides', count: 1 },
    effects: [
      { id: 'modify_stat', statId: 'stat.escape', mode: 'flat', value: 5, when: null },
      { id: 'modify_stat', statId: 'skill.survival', mode: 'flat', value: 10, when: null },
    ],
  },
];

export const progression: ProgressionDef = {
  // Doubles every 100 points, in percent, for the values 0, 100, 200 and so on up to 1000.
  powerSteps: [100, 200, 400, 800, 1600, 3200, 6400, 12_800, 25_600, 51_200, 102_400],
  // The power of a typical villager at the start, who is then worth exactly what their job brings.
  referencePower: 115,
  xpCurve: { base: 20, perPoint: 3, squareDivisor: 20 },
  startStat: { min: 5, max: 20 },
  startSkill: { min: 3, max: 12 },
  talent: { min: 15, max: 29 },
  ceilings: [
    { weight: 50, min: 40, max: 79 },
    { weight: 30, min: 80, max: 149 },
    { weight: 14, min: 150, max: 299 },
    { weight: 5, min: 300, max: 499 },
    { weight: 1, min: 500, max: 749 },
  ],
  giftPercent: 30,
  teacherTraining: { 'skill.teaching': 6 },
};
