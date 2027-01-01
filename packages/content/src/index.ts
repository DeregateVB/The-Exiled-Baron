import { activities } from './activities.ts';
import { cast } from './cast.ts';
import { dungeons } from './dungeons.ts';
import { items } from './items.ts';
import { jobs, needs, routines, ticksPerDay, traits } from './minds.ts';
import type { ContentPack } from './types.ts';

export type {
  ActivityDef,
  ActivityEffect,
  ActivityId,
  ActivityScores,
  CastId,
  CastMember,
  CastRole,
  ContentPack,
  DungeonDef,
  DungeonId,
  ItemDef,
  ItemId,
  JobDef,
  JobId,
  LootEntry,
  MandateScope,
  NeedDef,
  NeedId,
  RiskTolerance,
  RoutineBlock,
  RoutineDef,
  RoutineId,
  TraitDef,
  TraitId,
} from './types.ts';
export { validateContent } from './validate.ts';

export const content: ContentPack = {
  activities,
  items,
  needs,
  traits,
  jobs,
  routines,
  dungeons,
  cast,
  ticksPerDay,
};
