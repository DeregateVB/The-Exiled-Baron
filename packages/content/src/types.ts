/** Permanent content ID. Never rename or reuse one: saves refer to it. */
export type ActivityId = `activity.${string}`;
/** The IDs below follow the same rules as ActivityId. */
export type ItemId = `item.${string}`;
export type NeedId = `need.${string}`;
export type TraitId = `trait.${string}`;
export type JobId = `job.${string}`;
export type RoutineId = `routine.${string}`;
export type DungeonId = `dungeon.${string}`;
export type RecipeId = `recipe.${string}`;
export type ZoneId = `zone.${string}`;
export type BuildingId = `building.${string}`;
export type ModuleId = `module.${string}`;
/** Vehicles. */
export type CraftId = `craft.${string}`;
export type TierId = `tier.${string}`;
export type EventId = `event.${string}`;
export type StatId = `stat.${string}`;
export type SkillId = `skill.${string}`;
export type RankId = `rank.${string}`;
export type GiftId = `gift.${string}`;
export type PerkId = `perk.${string}`;
/** Used only within content. A person in a running world has a numeric ID. */
export type CastId = `cast.${string}`;

/**
 * Points added to an activity's score when someone decides what to do. May be negative.
 * For comparison: a need at its worst is worth 1000 points.
 */
export type ActivityScores = Readonly<Record<ActivityId, number>>;

/** Experience for stats and skills, each time something is finished. */
export type Training = Readonly<Record<StatId | SkillId, number>>;

/** All numbers are integers. Durations are in simulation ticks. */
export interface ActivityDef {
  readonly id: ActivityId;
  readonly label: string;
  readonly minTicks: number;
  readonly maxTicks: number;
  /** Points it always has. */
  readonly baseScore: number;
  /** Extra points when the work priority is at 100; scales down linearly to 0. */
  readonly workPriorityScore: number;
  /** Points while the person is injured. May be negative. */
  readonly injuredScore: number;
  /** Taken off a need in every tick of this activity, in which the need then does not rise. */
  readonly relief: Readonly<Record<NeedId, number>>;
  /** Can only be done with someone whose activity allows company. */
  readonly needsCompany: boolean;
  readonly allowsCompany: boolean;
  /** What finishing it does, apart from relief and talks. */
  readonly effect: ActivityEffect | null;
  /** What finishing it teaches, whoever does it. */
  readonly training: Training;
}

/** The IDs are effect primitives from `effect_primitives_registry.md`. */
export type ActivityEffect =
  /** New coins for the treasury. */
  | { readonly id: 'mint_coins'; readonly coins: number }
  /** The companion gets the job that the person's own job may give. Only offered to people who may appoint. */
  | { readonly id: 'appoint_helper' }
  /** Moves up to this many coins from the treasury to the person. Only offered within a mandate's budget. */
  | { readonly id: 'skim_coins'; readonly coins: number }
  /** Volunteers for a bounty. Offered once per open bounty; finishing it means that no party formed. */
  | { readonly id: 'join_party' }
  /** What a party does while it is away. Nobody chooses it; it starts when a party is complete. */
  | { readonly id: 'be_away' }
  /** Turns goods from the village stock into others. Offered once per recipe of this kind that the person can do. */
  | { readonly id: 'run_recipe'; readonly kind: RecipeKind }
  /** Adds a tick of work to the oldest building project in every tick. Only offered while there is one. */
  | { readonly id: 'build_project' };

export type RecipeKind = 'craft' | 'dismantle';

export interface ItemDef {
  readonly id: ItemId;
  readonly label: string;
  /** Coins it costs when the village has exactly `targetStock`. */
  readonly basePrice: number;
  /** How demanding it is to make, from 1 to 999. Raw goods have 1. */
  readonly tier: number;
  /** Units the village would like to have. */
  readonly targetStock: number;
}

export interface ItemQuantity {
  readonly itemId: ItemId;
  readonly quantity: number;
}

/** Turns goods into others, in one step when the work is done. */
export interface RecipeDef {
  readonly id: RecipeId;
  readonly label: string;
  readonly kind: RecipeKind;
  readonly inputs: readonly ItemQuantity[];
  readonly outputs: readonly ItemQuantity[];
  readonly workTicks: number;
  /** Only holders of these jobs can do it. */
  readonly jobIds: readonly JobId[];
  /** The craft level it takes, from 1 to 999: the `craftTier` of the job plus the skill. */
  readonly minTier: number;
  /** Makes the work faster, and adds to the craft level. */
  readonly skillId: SkillId | null;
  /** What finishing it teaches. */
  readonly training: Training;
}

/** A trader who comes by at fixed times. */
export interface CaravanDef {
  readonly intervalTicks: number;
  /** How many kinds of goods it is interested in per visit, drawn at random. */
  readonly goodsPerVisit: number;
  /** What it takes off the village's hands, above the target stock. */
  readonly buys: readonly ItemId[];
  /** What it brings when the village has less than half the target stock. */
  readonly sells: readonly ItemId[];
  /** Of the local price. It pays less than it asks, so trading back and forth never pays. */
  readonly buyPercent: number;
  readonly sellPercent: number;
  /** Units per kind of goods and visit. */
  readonly maxQuantity: number;
  /** Coins it carries whenever it arrives. */
  readonly reserve: number;
  /** The share of the treasury that one visit may cost at most. */
  readonly maxTreasuryPercent: number;
  /** What a visit with at least one deal teaches whoever bargains for the village. */
  readonly training: Training;
}

/** A need runs from 0 (content) to 10,000 (desperate). */
export interface NeedDef {
  readonly id: NeedId;
  readonly label: string;
  readonly risePerTick: number;
}

export interface TraitDef {
  readonly id: TraitId;
  readonly label: string;
  readonly activityScores: ActivityScores;
  /** Added to what this person feels about someone after each talk. May be negative. */
  readonly warmth: number;
  readonly effects: readonly PersonEffect[];
}

export interface JobDef {
  readonly id: JobId;
  readonly label: string;
  readonly activityScores: ActivityScores;
  /** Added to how well its holder fights. */
  readonly readiness: number;
  /** How skilled its holder is at crafting, from 0 (not at all) to 999. */
  readonly craftTier: number;
  /** Coins per day, paid out of the budget of the patron who gave the job. */
  readonly dailyWage: number;
  /** The job its holder may give to others. Null if none. */
  readonly appoints: JobId | null;
  /** What a finished shift of ordinary work teaches its holder. */
  readonly training: Training;
}

export interface RoutineDef {
  readonly id: RoutineId;
  readonly label: string;
  /** In order. The first starts at tick 0 of the day, and each lasts until the next one starts. */
  readonly blocks: readonly RoutineBlock[];
}

export interface RoutineBlock {
  readonly startTick: number;
  readonly activityScores: ActivityScores;
}

/** A place that parties go to for a bounty. */
export interface DungeonDef {
  readonly id: DungeonId;
  readonly label: string;
  /** On a scale of 1 to 999, like the strength of a party. */
  readonly dangerRating: number;
  /** Pressure runs from 0 to this. At this level the place is twice as dangerous. */
  readonly maxPressure: number;
  /** Ticks in which the pressure rises by 1. */
  readonly pressureRiseTicks: number;
  /** Taken off the pressure by a successful expedition. */
  readonly pressureRelief: number;
  /** There, before the party delves. */
  readonly travelTicks: number;
  readonly minDelveTicks: number;
  readonly maxDelveTicks: number;
  /** Each member of a successful party brings home one entry. */
  readonly lootTable: readonly LootEntry[];
  /** What a success teaches each member. Any other outcome teaches the survivors half of it. */
  readonly training: Training;
}

export interface LootEntry {
  readonly itemId: ItemId;
  readonly minQty: number;
  readonly maxQty: number;
  /** How likely the entry is, compared with the others. */
  readonly weight: number;
}

/** How far a role's authority reaches. With `self` it covers no one else, so they appoint nobody. */
export type MandateScope = 'village' | 'crew' | 'self';
export const MANDATE_SCOPES: readonly MandateScope[] = ['village', 'crew', 'self'];

/** 0 is cautious, 1 balanced, 2 bold. */
export type RiskTolerance = 0 | 1 | 2;
export const RISK_TOLERANCES: readonly RiskTolerance[] = [0, 1, 2];

/** Someone who is there when a new world starts. */
export interface CastMember {
  readonly id: CastId;
  readonly name: string;
  readonly traits: readonly TraitId[];
  readonly routineId: RoutineId;
  /** What they are good at from the start. Everything else is drawn like for anyone else. */
  readonly skills: Readonly<Record<SkillId, number>>;
  readonly role: CastRole | null;
}

export interface CastRole {
  readonly jobId: JobId;
  /** Null if the player made the appointment. Otherwise someone earlier in the cast who has a role. */
  readonly appointedBy: CastId | null;
  readonly mandateScope: MandateScope;
  /** Coins per day. */
  readonly budgetCap: number;
  readonly riskTolerance: RiskTolerance;
}

/** What a place is like, or how something changes that. Whole numbers, and changes may be negative. */
export interface Heat {
  readonly landValue: number;
  readonly noise: number;
  readonly hazard: number;
}

/** What a plot is meant for. Free to change until something stands or is planned there. */
export interface ZoneDef {
  readonly id: ZoneId;
  readonly label: string;
  /** Added on the plot itself. */
  readonly heat: Heat;
}

export interface BuildingDef {
  readonly id: BuildingId;
  readonly label: string;
  /** The only zone it may stand in. */
  readonly zoneId: ZoneId;
  readonly coinCost: number;
  readonly stockCost: readonly ItemQuantity[];
  /** Ticks for one builder. Two builders need half as long. */
  readonly workTicks: number;
  readonly levelTable: LevelTable;
  /** What it does while it is in service, at each level. Empty if it is only there. */
  readonly effects: PerLevel<readonly PlaceEffect[]>;
  /** How to raise it. Null if nobody can yet. */
  readonly upgrade: UpgradeDef | null;
  /** What it is good for and what that costs, for the player. Null if its numbers say it all. */
  readonly about: string | null;
}

/** How a building gets to levels 2 to 5. */
export interface UpgradeDef extends OverseerDef {
  /** The jobs that may be in charge. */
  readonly jobIds: readonly JobId[];
  /** In order, so the first one leads to level 2. */
  readonly steps: readonly [UpgradeStep, UpgradeStep, UpgradeStep, UpgradeStep];
}

export interface UpgradeStep extends WorksCost {
  /** Of the skill that the person in charge needs. */
  readonly minSkill: number;
}

/** What works on a building take. */
export interface WorksCost {
  /** From the treasury, within the daily budget of the person in charge. */
  readonly coinCost: number;
  readonly stockCost: readonly ItemQuantity[];
  /** Ticks for one builder. */
  readonly workTicks: number;
}

/** Who can be in charge of works. */
export interface OverseerDef {
  readonly skillId: SkillId;
  /** Points for or against it when someone with this trait is asked to take charge. */
  readonly appeal: Readonly<Record<TraitId, number>>;
}

/**
 * What a building or module in service does to the whole village. The IDs are primitives from
 * `effect_primitives_registry.md`. Two of the same kind do not count twice.
 */
export type PlaceEffect =
  /** Points for or against activities, for everyone. */
  | { readonly id: 'activity_scores'; readonly scores: ActivityScores }
  /** Takes more off a need in every tick of an activity that relieves it. */
  | {
      readonly id: 'extra_relief';
      readonly activityId: ActivityId;
      readonly needId: NeedId;
      readonly points: number;
    }
  /** Units that `lose_stock` takes less, or more if negative. */
  | { readonly id: 'vigilance'; readonly points: number }
  /** Percentage points on the chance that a talk ends in a quarrel. */
  | { readonly id: 'quarrel_chance'; readonly percent: number }
  /** Quarrels hurt feelings less, by this share, but now and then someone is injured. */
  | {
      readonly id: 'settle_quarrels';
      readonly feelingPercent: number;
      readonly injuryPercent: number;
      readonly injuredTicks: number;
    }
  /** Every expedition that is won brings more of something. */
  | { readonly id: 'extra_loot'; readonly itemId: ItemId; readonly quantity: number }
  /** Finishing a recipe gives back something that went into it, with this chance. */
  | {
      readonly id: 'extra_output';
      readonly recipeId: RecipeId;
      readonly itemId: ItemId;
      readonly quantity: number;
      readonly percent: number;
    }
  /** Skimming is noticed more often, and being caught costs more loyalty. */
  | { readonly id: 'strict_audit'; readonly percent: number; readonly loyalty: number }
  /**
   * A finished shift teaches holders of these jobs more, as long as the skill is below a value. While
   * nobody in the village has reached that value, those below it think too well of themselves.
   */
  | {
      readonly id: 'drill';
      readonly jobIds: readonly JobId[];
      readonly training: Training;
      readonly belowValue: number;
      /** Like the nerve of a person. */
      readonly unguidedNerve: number;
    };

/** One value for each level of a building, from 1 to 5. */
export type PerLevel<T> = readonly [T, T, T, T, T];
/** The highest level of a building. */
export const MAX_BUILDING_LEVEL = 5;
/** Of a building that gets no upkeep. From WORN on it works one level lower, and at WEAR_MAX not at all. */
export const WEAR_MAX = 100;
export const WORN = 50;

/** What a building is like at each level. */
export interface LevelTable {
  /** How many people can live in it. */
  readonly beds: PerLevel<number>;
  /** How many modules fit in. */
  readonly moduleSlots: PerLevel<number>;
  /** Coins per day. */
  readonly upkeep: PerLevel<number>;
  /** Added on its plot, and half of it on each plot next to it. */
  readonly heat: PerLevel<Heat>;
}

/** `active` is playable, `planned` is designed but not playable yet, `deferred` is for a much later era. */
export type DesignStatus = 'active' | 'planned' | 'deferred';
export const DESIGN_STATUSES: readonly DesignStatus[] = ['active', 'planned', 'deferred'];

/** The design of something in words. */
export interface DesignNotes {
  readonly status: DesignStatus;
  readonly effect: string;
  readonly tradeOff: string;
  readonly notes: string;
}

/**
 * Something that is not playable yet, with its permanent ID. The simulation never reads these. To make
 * one playable, move it to the list of its kind and give it numbers there.
 */
export interface PlannedDef<Id extends string> extends DesignNotes {
  readonly id: Id;
  readonly status: Exclude<DesignStatus, 'active'>;
  readonly label: string;
  readonly branch: string;
  /** From 1 to 999, like a skill. */
  readonly minRank: number;
}

/** A part that takes up one slot of a building. */
export interface ModuleDef extends DesignNotes {
  readonly id: ModuleId;
  readonly label: string;
  /** Where it fits, playable or planned. */
  readonly attachesTo: readonly (BuildingId | ZoneId)[];
  /** The jobs that may install it, playable or planned. */
  readonly installedBy: readonly JobId[];
  /** Others who may, for whom there is no job. Only words. */
  readonly otherInstallers: readonly string[];
  /** Its numbers. Null exactly as long as it is not `active`. */
  readonly play: ModulePlay | null;
}

/** What makes a module playable. */
export interface ModulePlay extends OverseerDef, WorksCost {
  readonly minSkill: number;
  /** Coins per day, on top of those of the building. */
  readonly upkeep: number;
  /** Added to that of the building. */
  readonly heat: Heat;
  /** What it does while the building is in service. */
  readonly effects: readonly PlaceEffect[];
  /** What it is good for and what that costs, for the player. */
  readonly about: string;
}

/** Everything that is not playable yet, apart from modules. */
export interface PlannedContent {
  readonly jobs: readonly PlannedDef<JobId>[];
  readonly zones: readonly PlannedDef<ZoneId>[];
  readonly buildings: readonly PlannedDef<BuildingId>[];
  readonly crafts: readonly PlannedDef<CraftId>[];
}

/** How far the settlement has come. */
export interface TierDef {
  readonly id: TierId;
  readonly label: string;
  /** People alive. */
  readonly minPopulation: number;
  /** Finished ones. */
  readonly minBuildings: number;
  /** The average over all plots, rounded down. */
  readonly maxHazard: number;
  /** Nobody new arrives beyond this many people alive. */
  readonly populationLimit: number;
}

/** A road or river between two plots that touch. */
export type PlotLink = readonly [number, number];

/** The land a new world starts with. */
export interface VillageDef {
  readonly columns: number;
  readonly rows: number;
  readonly roads: readonly PlotLink[];
  readonly rivers: readonly PlotLink[];
  /** Buildings that stand from the start. Their plots get the right zone. */
  readonly start: readonly { readonly plotId: number; readonly buildingId: BuildingId }[];
  /** What every plot has, and what a road or river adds on the plots it touches. */
  readonly baseHeat: Heat;
  readonly roadHeat: Heat;
  readonly riverHeat: Heat;
}

/** What people who arrive later are made of. */
export interface NewcomersDef {
  /** Each is used at most once per world. */
  readonly names: readonly string[];
  readonly traitIds: readonly TraitId[];
  readonly maxTraits: number;
  readonly routineIds: readonly RoutineId[];
}

/** Something that happens to the village by itself. It is never offered while it could not change anything. */
export interface EventDef {
  readonly id: EventId;
  readonly label: string;
  /** Percent per interval. */
  readonly chance: number;
  /** Added to the chance for each point of average hazard. */
  readonly chancePerHazard: number;
  /** Needs at least this tier. Null if any will do. */
  readonly minTierId: TierId | null;
  readonly effect: EventEffect;
}

/** The IDs are effect primitives from `effect_primitives_registry.md`. */
export type EventEffect =
  /** Someone new arrives, if there is a free bed and the tier allows it. */
  | { readonly id: 'welcome_newcomer' }
  /** Moves this share of every living person's purse to the treasury. */
  | { readonly id: 'tax_purses'; readonly percent: number }
  /** New coins for the treasury, and one more for so many points of land value along the roads. */
  | { readonly id: 'mint_toll'; readonly coins: number; readonly landValuePerCoin: number }
  /** Takes some units of one of these goods, never more than there are. */
  | { readonly id: 'lose_stock'; readonly itemIds: readonly ItemId[]; readonly maxQuantity: number }
  /** Makes a dungeon more restless, up to its `maxPressure`. */
  | { readonly id: 'raise_pressure'; readonly dungeonId: DungeonId; readonly points: number };

/** Grows with use, from 1 to 999. */
export interface StatDef {
  readonly id: StatId;
  readonly label: string;
  readonly short: string;
}

export interface SkillDef {
  readonly id: SkillId;
  readonly label: string;
}

/** Follows from stats, skills and effects. What each one does is up to the system that asks for it. */
export interface DerivedStatDef {
  readonly id: StatId;
  readonly label: string;
  readonly unit: '' | '%';
  readonly base: number;
  /** Weights. Their weighted average is the score. */
  readonly sources: Readonly<Record<StatId | SkillId, number>>;
  /** Points added for every 100 points of the score. */
  readonly percent: number;
}

/** What a value of a stat or skill is called. */
export interface RankDef {
  readonly id: RankId;
  readonly label: string;
  readonly minValue: number;
  /** Goes into the chronicle for everyone who reaches it, not only for the first. */
  readonly alwaysNews: boolean;
}

/** What people are counted for. A dungeon stands for the expeditions won there. */
export const DEED_IDS = [
  /** Someone of their party, or a friend, was injured or died. */
  'deed.ally_losses',
  /** Buildings finished while they were helping. */
  'deed.builds',
  'deed.crafts',
  /** Came home alive, whatever the outcome. */
  'deed.expeditions',
  /** Injuries that healed. */
  'deed.recoveries',
  'deed.shifts',
  /** Came home alive although an omen struck the dungeon in the meantime. */
  'deed.tides',
  /** Pieces of work finished, and caravan visits they bargained with. */
  'deed.trades',
] as const;
export type DeedId = (typeof DEED_IDS)[number] | DungeonId;

export interface DeedCount {
  readonly deed: DeedId;
  readonly count: number;
}

/** When an effect counts. */
export type EffectCondition =
  | { readonly id: 'in_dungeon'; readonly dungeonId: DungeonId }
  /** Someone of their party, or a friend, was injured or died within this many ticks. */
  | { readonly id: 'ally_harmed'; readonly ticks: number }
  /** Towards someone who is not a friend. */
  | { readonly id: 'towards_stranger' };

/** What traits, gifts and perks do. The IDs are primitives from `effect_primitives_registry.md`. */
export type PersonEffect =
  | {
      readonly id: 'modify_stat';
      /** Also a skill, or a derived stat. */
      readonly statId: StatId | SkillId;
      readonly mode: 'flat' | 'pct';
      readonly value: number;
      readonly when: EffectCondition | null;
    }
  /** More or less experience, as long as the stat or skill is below a value. */
  | { readonly id: 'skill_gain'; readonly percent: number; readonly belowValue: number }
  /** Raises how far someone can get. */
  | { readonly id: 'modify_ceiling'; readonly points: number }
  /** Turns a death into an injury, at most once in so many ticks. */
  | { readonly id: 'on_fatal'; readonly cooldownTicks: number }
  /** Added to what others feel about this person after each talk. */
  | { readonly id: 'peer_feeling'; readonly points: number };

export interface GiftDef {
  readonly id: GiftId;
  readonly label: string;
  /** What brings it to light. Null if only its own effect does. */
  readonly reveal: DeedCount | null;
  readonly effects: readonly PersonEffect[];
}

export interface PerkDef {
  readonly id: PerkId;
  readonly label: string;
  readonly kind: 'perk' | 'scar';
  readonly unlock: DeedCount;
  readonly effects: readonly PersonEffect[];
}

export interface IntegerRange {
  readonly min: number;
  readonly max: number;
}

export interface ProgressionDef {
  /** What a value multiplies strength by, in percent, for 0, 100, 200 up to 1000. In between it is a straight line. */
  readonly powerSteps: readonly number[];
  /** At this power, someone is worth exactly what their job brings. */
  readonly referencePower: number;
  /** Experience from value v to v + 1: base + perPoint * v + v * v / squareDivisor, rounded down. */
  readonly xpCurve: {
    readonly base: number;
    readonly perPoint: number;
    readonly squareDivisor: number;
  };
  readonly startStat: IntegerRange;
  readonly startSkill: IntegerRange;
  /** The one skill that a newcomer is best at. */
  readonly talent: IntegerRange;
  /** How far people can get. Hidden from the player. */
  readonly ceilings: readonly (IntegerRange & { readonly weight: number })[];
  /** How many people have a gift. */
  readonly giftPercent: number;
  /** What teaching someone teaches the teacher. */
  readonly teacherTraining: Training;
}

export interface ContentPack {
  readonly activities: readonly ActivityDef[];
  readonly items: readonly ItemDef[];
  readonly needs: readonly NeedDef[];
  readonly traits: readonly TraitDef[];
  readonly jobs: readonly JobDef[];
  readonly routines: readonly RoutineDef[];
  readonly dungeons: readonly DungeonDef[];
  readonly recipes: readonly RecipeDef[];
  readonly caravan: CaravanDef;
  readonly zones: readonly ZoneDef[];
  readonly buildings: readonly BuildingDef[];
  readonly modules: readonly ModuleDef[];
  readonly planned: PlannedContent;
  readonly stats: readonly StatDef[];
  readonly derivedStats: readonly DerivedStatDef[];
  readonly skills: readonly SkillDef[];
  /** From the lowest to the highest, so the order matters, as for tiers. */
  readonly ranks: readonly RankDef[];
  readonly gifts: readonly GiftDef[];
  readonly perks: readonly PerkDef[];
  readonly progression: ProgressionDef;
  /** From the smallest to the largest: here the order matters too. */
  readonly tiers: readonly TierDef[];
  readonly village: VillageDef;
  readonly newcomers: NewcomersDef;
  readonly events: readonly EventDef[];
  /** One roll for an event in this many ticks. */
  readonly eventIntervalTicks: number;
  /** The order matters, unlike in the other lists: the first member becomes person 1. */
  readonly cast: readonly CastMember[];
  readonly ticksPerDay: number;
}
