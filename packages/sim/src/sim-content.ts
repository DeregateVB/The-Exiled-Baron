import type {
  ActivityDef,
  ActivityId,
  ActivityScores,
  BuildingDef,
  BuildingId,
  CaravanDef,
  ContentPack,
  DungeonDef,
  DerivedStatDef,
  DungeonId,
  EventDef,
  GiftDef,
  GiftId,
  ItemDef,
  ModuleDef,
  ModuleId,
  ItemId,
  JobDef,
  JobId,
  NeedDef,
  NewcomersDef,
  PerkDef,
  PerkId,
  ProgressionDef,
  RankDef,
  RecipeDef,
  RecipeId,
  RoutineDef,
  RoutineId,
  SkillDef,
  SkillId,
  StatDef,
  StatId,
  TierDef,
  TraitDef,
  TraitId,
  VillageDef,
  ZoneDef,
  ZoneId,
} from '@exiled-baron/content';

/** Content arranged for the tick loop. */
export interface SimContent {
  /** Sorted by permanent ID, so the order of entries in content files is irrelevant. */
  readonly activities: readonly ActivityDef[];
  readonly needs: readonly NeedDef[];
  readonly dungeons: readonly DungeonDef[];
  readonly items: readonly ItemDef[];
  readonly recipes: readonly RecipeDef[];
  readonly caravan: CaravanDef;
  readonly events: readonly EventDef[];
  /** In the order of content: from the smallest to the largest. */
  readonly tiers: readonly TierDef[];
  readonly village: VillageDef;
  readonly newcomers: NewcomersDef;
  readonly stats: readonly StatDef[];
  readonly skills: readonly SkillDef[];
  /** All skills, then all stats. */
  readonly trainableIds: readonly (SkillId | StatId)[];
  /** In the order of content: from the lowest to the highest. */
  readonly ranks: readonly RankDef[];
  readonly gifts: readonly GiftDef[];
  readonly perks: readonly PerkDef[];
  readonly progression: ProgressionDef;
  readonly derivedStatById: ReadonlyMap<StatId, DerivedStatDef>;
  readonly giftById: ReadonlyMap<GiftId, GiftDef>;
  readonly perkById: ReadonlyMap<PerkId, PerkDef>;
  readonly activityById: ReadonlyMap<ActivityId, ActivityDef>;
  readonly traitById: ReadonlyMap<TraitId, TraitDef>;
  readonly jobById: ReadonlyMap<JobId, JobDef>;
  readonly routineById: ReadonlyMap<RoutineId, RoutineDef>;
  readonly dungeonById: ReadonlyMap<DungeonId, DungeonDef>;
  readonly itemById: ReadonlyMap<ItemId, ItemDef>;
  readonly recipeById: ReadonlyMap<RecipeId, RecipeDef>;
  readonly zoneById: ReadonlyMap<ZoneId, ZoneDef>;
  readonly buildingById: ReadonlyMap<BuildingId, BuildingDef>;
  readonly moduleById: ReadonlyMap<ModuleId, ModuleDef>;
  readonly ticksPerDay: number;
  readonly eventIntervalTicks: number;
}

export function arrangeContent(pack: ContentPack): SimContent {
  const stats = sortedById(pack.stats);
  const skills = sortedById(pack.skills);
  return {
    activities: sortedById(pack.activities),
    needs: sortedById(pack.needs),
    dungeons: sortedById(pack.dungeons),
    items: sortedById(pack.items),
    recipes: sortedById(pack.recipes),
    caravan: pack.caravan,
    events: sortedById(pack.events),
    tiers: pack.tiers,
    village: pack.village,
    newcomers: pack.newcomers,
    stats,
    skills,
    trainableIds: [...skills, ...stats].map(({ id }) => id),
    ranks: pack.ranks,
    gifts: sortedById(pack.gifts),
    perks: sortedById(pack.perks),
    progression: pack.progression,
    derivedStatById: new Map(pack.derivedStats.map((entry) => [entry.id, entry])),
    giftById: new Map(pack.gifts.map((entry) => [entry.id, entry])),
    perkById: new Map(pack.perks.map((entry) => [entry.id, entry])),
    activityById: new Map(pack.activities.map((entry) => [entry.id, entry])),
    traitById: new Map(pack.traits.map((entry) => [entry.id, entry])),
    jobById: new Map(pack.jobs.map((entry) => [entry.id, entry])),
    routineById: new Map(pack.routines.map((entry) => [entry.id, entry])),
    dungeonById: new Map(pack.dungeons.map((entry) => [entry.id, entry])),
    itemById: new Map(pack.items.map((entry) => [entry.id, entry])),
    recipeById: new Map(pack.recipes.map((entry) => [entry.id, entry])),
    zoneById: new Map(pack.zones.map((entry) => [entry.id, entry])),
    buildingById: new Map(pack.buildings.map((entry) => [entry.id, entry])),
    moduleById: new Map(pack.modules.map((entry) => [entry.id, entry])),
    ticksPerDay: pack.ticksPerDay,
    eventIntervalTicks: pack.eventIntervalTicks,
  };
}

/** What a routine favours at this tick. */
export function routineScores(routine: RoutineDef, tick: number, ticksPerDay: number): ActivityScores {
  const tickOfDay = tick % ticksPerDay;
  return routine.blocks.findLast(({ startTick }) => startTick <= tickOfDay)?.activityScores ?? {};
}

function sortedById<T extends { readonly id: string }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
