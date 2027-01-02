import type {
  BuildingId,
  DungeonId,
  EventId,
  GiftId,
  ModuleId,
  PerkId,
  SkillId,
  TierId,
} from '@exiled-baron/content';
import type { WorldState } from './world.ts';

/** The oldest make room for new ones. */
export const MILESTONES_KEPT = 200;

/** Permanent codes, in saves and hashes. Never rename or reuse one. */
export const MILESTONE_CODES = [
  /** `contentId` is the building, `value` the plot. */
  'building_completed',
  /** For lack of upkeep. `contentId` is the building, `value` the plot. */
  'building_ruined',
  /** `contentId` is the building, `value` its new level. */
  'building_upgraded',
  /** `value` is the coins that changed hands, in both directions. */
  'caravan_big_trade',
  /** Someone died there. */
  'expedition_death',
  /** Someone should have died there, but did not. */
  'expedition_escape',
  /** Won against the odds. `value` is the chance they had, in percent. */
  'expedition_major_win',
  /** A gift came to light. */
  'gift_revealed',
  /** `contentId` is the module, `value` the plot. */
  'module_installed',
  /** Taken out, or replaced. `contentId` is the module, `value` the plot. */
  'module_removed',
  'perk_earned',
  /** Long enough dead to be archived. `value` is the coins that went from their purse to the treasury. */
  'person_archived',
  /** `contentId` is the event. */
  'rare_omen',
  /** The settlement. `value` is 1 if it grew and -1 if it fell back. */
  'tier_changed',
  /** A new rank in the skill `contentId`, which is now at `value`. */
  'tier_reached',
  /** The person in charge died or lost their job. `contentId` is the building, `value` the plot. */
  'works_stopped',
] as const;
export type MilestoneCode = (typeof MILESTONE_CODES)[number];

/** Something worth remembering. Turning it into words is the host's job. */
export interface Milestone {
  readonly tick: number;
  readonly code: MilestoneCode;
  /** Who it is about, also once they are archived. Null if it is about the village. */
  readonly personId: number | null;
  readonly contentId:
    | BuildingId
    | DungeonId
    | EventId
    | GiftId
    | ModuleId
    | PerkId
    | SkillId
    | TierId
    | null;
  /** 0 if the code has no use for it. */
  readonly value: number;
}

export function chronicle(
  { tick, chronicle: entries }: Pick<WorldState, 'tick' | 'chronicle'>,
  code: MilestoneCode,
  { personId = null, contentId = null, value = 0 }: Partial<Omit<Milestone, 'tick' | 'code'>>,
): void {
  entries.push({ tick, code, personId, contentId, value });
  if (entries.length > MILESTONES_KEPT) {
    entries.shift();
  }
}
