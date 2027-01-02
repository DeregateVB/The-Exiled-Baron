import { activities } from './activities.ts';
import { caravan } from './caravan.ts';
import { cast } from './cast.ts';
import { dungeons } from './dungeons.ts';
import { eventIntervalTicks, events } from './events.ts';
import { items } from './items.ts';
import { jobs, needs, routines, ticksPerDay, traits } from './minds.ts';
import { recipes } from './recipes.ts';
import type { ContentPack } from './types.ts';
import { buildings, newcomers, tiers, village, zones } from './village.ts';

export type {
  ActivityDef,
  ActivityEffect,
  ActivityId,
  ActivityScores,
  BuildingDef,
  BuildingId,
  CaravanDef,
  CastId,
  CastMember,
  CastRole,
  ContentPack,
  DungeonDef,
  DungeonId,
  EventDef,
  EventEffect,
  EventId,
  Heat,
  ItemDef,
  ItemId,
  ItemQuantity,
  JobDef,
  JobId,
  LootEntry,
  MandateScope,
  NeedDef,
  NeedId,
  NewcomersDef,
  PlotLink,
  RecipeDef,
  RecipeId,
  RecipeKind,
  RiskTolerance,
  RoutineBlock,
  RoutineDef,
  RoutineId,
  TierDef,
  TierId,
  TraitDef,
  TraitId,
  VillageDef,
  ZoneDef,
  ZoneId,
} from './types.ts';
export { HEAT_MAX, validateContent } from './validate.ts';

export const content: ContentPack = {
  activities,
  items,
  needs,
  traits,
  jobs,
  routines,
  dungeons,
  recipes,
  caravan,
  zones,
  buildings,
  tiers,
  village,
  newcomers,
  events,
  eventIntervalTicks,
  cast,
  ticksPerDay,
};
