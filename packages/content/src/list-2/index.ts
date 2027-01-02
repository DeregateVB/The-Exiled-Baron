import { bosses } from './bosses.ts';
import { plannedDungeons } from './dungeons.ts';
import { plannedEvents } from './events.ts';
import { plainMonsters } from './monsters-endless-plain.ts';
import { forestMonsters } from './monsters-forbidden-forest.ts';
import { mountainMonsters } from './monsters-snowy-mountains.ts';
import { ubiquitousMonsters } from './monsters-ubiquitous.ts';
import { undercroftMonsters } from './monsters-undercroft.ts';
import { rares } from './rares.ts';
import { statuses } from './statuses.ts';
import type { List2 } from './types.ts';

export type {
  Affinity,
  BossDef,
  BossId,
  FloorRange,
  Habitat,
  List2,
  List2Def,
  MonsterDef,
  MonsterId,
  PlannedDungeon,
  PlannedEvent,
  RareDef,
  RareId,
  Region,
  StatusHookDef,
  StatusId,
  StatusTrigger,
  ThreatDef,
} from './types.ts';
export { validateList2 } from './validate.ts';

/**
 * Dungeons, monsters, bosses, rare spawns and events that are designed but not playable, and the
 * statuses they name. Only checks read this. To make an entry playable, move it to the list of its
 * kind in the content pack and give it numbers there.
 */
export const list2: List2 = {
  statuses,
  dungeons: plannedDungeons,
  monsters: [
    ...ubiquitousMonsters,
    ...forestMonsters,
    ...mountainMonsters,
    ...plainMonsters,
    ...undercroftMonsters,
  ],
  bosses,
  rares,
  events: plannedEvents,
};
