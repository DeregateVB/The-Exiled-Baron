import { activities } from './activities.ts';
import { caravan } from './caravan.ts';
import { cast } from './cast.ts';
import { dungeons } from './dungeons.ts';
import { eventIntervalTicks, events } from './events.ts';
import { items } from './items.ts';
import { jobs, needs, routines, ticksPerDay, traits } from './minds.ts';
import { derivedStats, gifts, perks, progression, ranks, skills, stats } from './progression.ts';
import { modules } from './modules.ts';
import { plannedBuildings } from './planned/buildings.ts';
import { plannedCrafts } from './planned/crafts.ts';
import { plannedJobs } from './planned/jobs.ts';
import { plannedZones } from './planned/zones.ts';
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
  CraftId,
  DeedCount,
  DeedId,
  DerivedStatDef,
  DesignStatus,
  DungeonDef,
  DungeonId,
  EffectCondition,
  EventDef,
  EventEffect,
  EventId,
  GiftDef,
  GiftId,
  Heat,
  ItemDef,
  ItemId,
  ItemQuantity,
  JobDef,
  JobId,
  LevelTable,
  LootEntry,
  MandateScope,
  ModuleDef,
  ModuleId,
  ModulePlay,
  NeedDef,
  NeedId,
  NewcomersDef,
  OverseerDef,
  PerkDef,
  PerkId,
  PerLevel,
  PersonEffect,
  PlaceEffect,
  PlannedContent,
  PlannedDef,
  PlotLink,
  ProgressionDef,
  RankDef,
  RankId,
  RecipeDef,
  RecipeId,
  RecipeKind,
  RiskTolerance,
  RoutineBlock,
  RoutineDef,
  RoutineId,
  SkillDef,
  SkillId,
  StatDef,
  StatId,
  TierDef,
  TierId,
  Training,
  TraitDef,
  TraitId,
  UpgradeDef,
  UpgradeStep,
  VillageDef,
  WorksCost,
  ZoneDef,
  ZoneId,
} from './types.ts';
export { DEED_IDS, MAX_BUILDING_LEVEL, WEAR_MAX, WORN } from './types.ts';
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
  modules,
  planned: {
    jobs: plannedJobs,
    zones: plannedZones,
    buildings: plannedBuildings,
    crafts: plannedCrafts,
  },
  tiers,
  village,
  newcomers,
  events,
  eventIntervalTicks,
  cast,
  ticksPerDay,
  stats,
  derivedStats,
  skills,
  ranks,
  gifts,
  perks,
  progression,
};
