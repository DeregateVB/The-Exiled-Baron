import type {
  ActivityDef,
  ActivityId,
  ActivityScores,
  CaravanDef,
  ContentPack,
  DungeonDef,
  DungeonId,
  ItemDef,
  ItemId,
  JobDef,
  JobId,
  NeedDef,
  RecipeDef,
  RecipeId,
  RoutineDef,
  RoutineId,
  TraitDef,
  TraitId,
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
  readonly activityById: ReadonlyMap<ActivityId, ActivityDef>;
  readonly traitById: ReadonlyMap<TraitId, TraitDef>;
  readonly jobById: ReadonlyMap<JobId, JobDef>;
  readonly routineById: ReadonlyMap<RoutineId, RoutineDef>;
  readonly dungeonById: ReadonlyMap<DungeonId, DungeonDef>;
  readonly itemById: ReadonlyMap<ItemId, ItemDef>;
  readonly recipeById: ReadonlyMap<RecipeId, RecipeDef>;
  readonly ticksPerDay: number;
}

export function arrangeContent(pack: ContentPack): SimContent {
  return {
    activities: sortedById(pack.activities),
    needs: sortedById(pack.needs),
    dungeons: sortedById(pack.dungeons),
    items: sortedById(pack.items),
    recipes: sortedById(pack.recipes),
    caravan: pack.caravan,
    activityById: new Map(pack.activities.map((entry) => [entry.id, entry])),
    traitById: new Map(pack.traits.map((entry) => [entry.id, entry])),
    jobById: new Map(pack.jobs.map((entry) => [entry.id, entry])),
    routineById: new Map(pack.routines.map((entry) => [entry.id, entry])),
    dungeonById: new Map(pack.dungeons.map((entry) => [entry.id, entry])),
    itemById: new Map(pack.items.map((entry) => [entry.id, entry])),
    recipeById: new Map(pack.recipes.map((entry) => [entry.id, entry])),
    ticksPerDay: pack.ticksPerDay,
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
