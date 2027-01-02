import type { StatusHookDef } from './types.ts';

/** What monsters and events may put on people. Hooks for a later batch: no numbers, and nothing applies them. */
export const statuses: readonly StatusHookDef[] = [
  {
    id: 'status.bleed',
    label: 'Bleed',
    meaning: 'An open wound that costs health until someone closes it.',
    trigger: 'each_tick',
  },
  {
    id: 'status.blind',
    label: 'Blind',
    meaning: 'Sees little, so attacks miss and dangers go unnoticed.',
    trigger: 'on_attack',
  },
  {
    id: 'status.burn',
    label: 'Burn',
    meaning: 'Fire that keeps hurting until it is put out.',
    trigger: 'each_tick',
  },
  {
    id: 'status.charm',
    label: 'Charm',
    meaning: 'Takes the side of whoever cast it.',
    trigger: 'before_action',
  },
  {
    id: 'status.chilled',
    label: 'Chilled',
    meaning: 'Stiff with cold, so everything takes longer.',
    trigger: 'before_action',
  },
  {
    id: 'status.confusion',
    label: 'Confusion',
    meaning: 'Mistakes friends for foes and the wrong way for the right one.',
    trigger: 'before_action',
  },
  {
    id: 'status.corrode',
    label: 'Corrode',
    meaning: 'Eats into armor, so it protects less with every hit.',
    trigger: 'on_hit_taken',
  },
  {
    id: 'status.curse',
    label: 'Curse',
    meaning: 'A hex that weakens blessings and other help.',
    trigger: 'on_aid',
  },
  {
    id: 'status.disease',
    label: 'Disease',
    meaning: 'An illness that spreads to people nearby.',
    trigger: 'on_contact',
  },
  {
    id: 'status.exhaust',
    label: 'Exhaust',
    meaning: 'Drains stamina, so strength gives out early.',
    trigger: 'each_tick',
  },
  {
    id: 'status.fear',
    label: 'Fear',
    meaning: 'Loses nerve and may run instead of acting.',
    trigger: 'before_action',
  },
  {
    id: 'status.immobilize',
    label: 'Immobilize',
    meaning: 'Held in place: can act, but neither move nor retreat.',
    trigger: 'on_move',
  },
  {
    id: 'status.paralyze',
    label: 'Paralyze',
    meaning: 'Muscles lock up, so an action may fail.',
    trigger: 'before_action',
  },
  {
    id: 'status.petrify',
    label: 'Petrify',
    meaning: 'Turns to stone and can do nothing until freed.',
    trigger: 'before_action',
  },
  {
    id: 'status.poison',
    label: 'Poison',
    meaning: 'Venom that costs health until it is treated.',
    trigger: 'each_tick',
  },
  {
    id: 'status.rot',
    label: 'Rot',
    meaning: 'Decaying flesh, so healing does less.',
    trigger: 'on_heal',
  },
  {
    id: 'status.silence',
    label: 'Silence',
    meaning: 'Can neither cast spells nor call out orders.',
    trigger: 'on_cast',
  },
  {
    id: 'status.sleep',
    label: 'Sleep',
    meaning: 'Does nothing until something wakes them.',
    trigger: 'before_action',
  },
  {
    id: 'status.slow',
    label: 'Slow',
    meaning: 'Moves slowly and falls behind the others.',
    trigger: 'on_move',
  },
  {
    id: 'status.stun',
    label: 'Stun',
    meaning: 'Dazed, and loses an action.',
    trigger: 'before_action',
  },
];
