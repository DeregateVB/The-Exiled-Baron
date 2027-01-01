import { activities } from './activities.ts';
import { cast } from './cast.ts';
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
  ItemDef,
  ItemId,
  JobDef,
  JobId,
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
  cast,
  ticksPerDay,
};
