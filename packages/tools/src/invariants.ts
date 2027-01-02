import type { BuildingDef, BuildingId, ContentPack, DungeonId, ItemId, JobId, ModuleDef, ZoneId } from '@exiled-baron/content';
import {
  coinsInEscrow,
  coinsInProjects,
  type Command,
  type EconomyReport,
  type ExpeditionOutcome,
  FEELING_MAX,
  findDistrictProblems,
  findGuildProblems,
  findHistoryProblems,
  findLineageProblems,
  highestPrice,
  knownIds,
  lowestPrice,
  LOYALTY_MAX,
  MAX_APPOINTMENT_DEPTH,
  MAX_BUILDERS,
  MAX_PARTY_SIZE,
  MEMORIES_KEPT,
  MILESTONES_KEPT,
  MS_PER_TICK,
  NEED_MAX,
  type Person,
  PRICE_SAMPLES_KEPT,
  REASONS_KEPT,
  replay,
  SAFE_VILLAGE_SIZE,
  type SavedGame,
  Simulation,
  VALUE_MAX,
  type WorldOptions,
  type WorldState,
} from '@exiled-baron/sim';

const isCount = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

/** Lists every rule the world breaks; an empty list means it is sound. */
export function findViolations(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];

  const itemIds = new Set(content.items.map(({ id }) => id));
  for (const [id, quantity] of Object.entries(world.stock)) {
    if (!isCount(quantity)) {
      problems.push(`stock of ${id} is ${quantity}`);
    }
    if (!itemIds.has(id as ItemId)) {
      problems.push(`stock refers to unknown item ${id}`);
    }
  }

  problems.push(...findMarketProblems(world, content));
  problems.push(...findVillageProblems(world, content));

  const activityIds = new Set(content.activities.map(({ id }) => id));
  let previousId = 0;
  for (const { id, activityId } of world.people) {
    if (!(id > previousId)) {
      problems.push(`person ID ${id} is out of order or duplicated`);
    }
    previousId = id;
    if (activityId !== null && !activityIds.has(activityId)) {
      problems.push(`person ${id} refers to unknown activity ${activityId}`);
    }
  }
  problems.push(...findHistoryProblems(world));
  problems.push(...findGrowthProblems(world, content));
  problems.push(...findMindProblems(world, content));
  problems.push(...findGuildProblems(world, world.people, world.appointments));
  problems.push(...findExpeditionProblems(world, content));

  problems.push(...findLineageProblems(world.appointments, new Set(world.people.map(({ id }) => id))));
  const jobIds = new Set(content.jobs.map(({ id }) => id));
  for (const appointment of world.appointments) {
    const { personId, jobId, appointedAtTick, appointmentDepth } = appointment;
    const { budgetCap, budgetSpent, riskTolerance, loyalty } = appointment;
    if (appointmentDepth > MAX_APPOINTMENT_DEPTH) {
      problems.push(`person ${personId} was appointed ${appointmentDepth} steps down`);
    }
    if (!isCount(budgetCap) || !isCount(budgetSpent)) {
      problems.push(`person ${personId} has spent ${budgetSpent} of ${budgetCap} coins`);
    }
    if (![0, 1, 2].includes(riskTolerance)) {
      problems.push(`person ${personId} has risk tolerance ${riskTolerance}`);
    }
    if (!isCount(loyalty) || loyalty > LOYALTY_MAX) {
      problems.push(`person ${personId} has loyalty ${loyalty}`);
    }
    if (!jobIds.has(jobId)) {
      problems.push(`person ${personId} holds unknown ${jobId}`);
    }
    if (appointedAtTick > world.tick) {
      problems.push(`person ${personId} was appointed in the future`);
    }
  }

  if (!isCount(world.treasury)) {
    problems.push(`treasury is ${world.treasury}`);
  }
  for (const { id, purse } of world.people) {
    if (!isCount(purse)) {
      problems.push(`the purse of person ${id} holds ${purse}`);
    }
  }
  // Add every new holder of coins to this sum. The archive holds none: estates go to the treasury.
  const coinsHeld = world.people.reduce(
    (sum, { purse }) => sum + purse,
    world.treasury + coinsInEscrow(world) + coinsInProjects(world) + world.caravanReserve,
  );
  if (coinsHeld !== world.moneyIssued) {
    problems.push(`${coinsHeld} coins are held but ${world.moneyIssued} were issued`);
  }

  return problems;
}

/** Prices are within their limits, and whoever crafts works on a recipe that exists. */
function findMarketProblems(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];
  const items = new Map(content.items.map((item) => [item.id, item]));
  const checkPrice = (id: ItemId, price: number, name: string): void => {
    const item = items.get(id);
    if (!item) {
      problems.push(`${name} refers to unknown item ${id}`);
    } else if (!isCount(price) || price < lowestPrice(item) || price > highestPrice(item)) {
      problems.push(`${name} of ${id} is ${price}`);
    }
  };
  for (const [id, price] of Object.entries(world.marketPrice)) {
    checkPrice(id as ItemId, price, 'price');
  }
  for (const [id, samples] of Object.entries(world.priceHistory)) {
    if (samples.length > PRICE_SAMPLES_KEPT) {
      problems.push(`${samples.length} prices of ${id} are kept`);
    }
    for (const price of samples) {
      checkPrice(id as ItemId, price, 'past price');
    }
  }
  if (!isCount(world.caravanReserve)) {
    problems.push(`the caravan holds ${world.caravanReserve} coins`);
  }
  if (!isCount(world.nextCaravanTick) || world.nextCaravanTick < world.tick) {
    problems.push(`the caravan is overdue since tick ${world.nextCaravanTick}`);
  }
  if (world.lastCaravanVisit && world.lastCaravanVisit.tick >= world.tick) {
    problems.push(`the last caravan came in the future, at tick ${world.lastCaravanVisit.tick}`);
  }
  const kindOf = new Map<string, string>(content.recipes.map(({ id, kind }) => [id, kind]));
  for (const { id, activityId, recipeId } of world.people) {
    const effect = content.activities.find((activity) => activity.id === activityId)?.effect;
    const expected = effect?.id === 'run_recipe' ? effect.kind : undefined;
    if ((recipeId === null ? undefined : (kindOf.get(recipeId) ?? 'unknown')) !== expected) {
      problems.push(`person ${id} does ${activityId} with the recipe ${recipeId}`);
    }
  }
  return problems;
}

/** The land holds together, refers only to content, and people build exactly while there is something to build. */
function findVillageProblems(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems = findDistrictProblems(world);
  const zoneIds = new Set(content.zones.map(({ id }) => id));
  const itemIds = new Set<string>(content.items.map(({ id }) => id));
  const buildings = new Map(content.buildings.map((building) => [building.id, building]));
  if (!content.tiers.some(({ id }) => id === world.tierId)) {
    problems.push(`the settlement has the unknown ${world.tierId}`);
  }
  const modules = new Map(content.modules.map((entry) => [entry.id, entry]));
  for (const { id, zoneId, buildingId, level, moduleIds } of world.plots) {
    const table = buildingId === null ? undefined : buildings.get(buildingId)?.levelTable;
    if (table && moduleIds.length > (table.moduleSlots[level - 1] ?? 0)) {
      problems.push(`plot ${id} has more modules than slots`);
    }
    for (const moduleId of moduleIds) {
      const places = modules.get(moduleId)?.attachesTo ?? [];
      if (!places.some((place) => place === buildingId || place === zoneId)) {
        problems.push(`plot ${id} has ${moduleId}, which is unknown or does not fit there`);
      }
    }
    if (zoneId !== null && !zoneIds.has(zoneId)) {
      problems.push(`plot ${id} refers to unknown ${zoneId}`);
    }
    const planned = world.projects.find(({ plotId }) => plotId === id)?.buildingId ?? null;
    const used = buildingId ?? planned;
    if (used !== null && buildings.get(used)?.zoneId !== zoneId) {
      problems.push(`plot ${id} has ${used}, which is unknown or belongs in another zone`);
    }
  }
  for (const { plotId, kind, moduleId, replacesId, buildingId, overseerId } of world.projects) {
    if (overseerId === null) {
      continue;
    }
    const plot = world.plots.find(({ id }) => id === plotId);
    const { upgrade, levelTable } = buildings.get(buildingId) ?? {};
    const module = moduleId === null ? undefined : modules.get(moduleId);
    const jobId = world.appointments.find(({ personId }) => personId === overseerId)?.jobId;
    const allowed: readonly string[] = (moduleId === null ? upgrade?.jobIds : module?.installedBy) ?? [];
    if (jobId === undefined || !allowed.includes(jobId)) {
      problems.push(`person ${overseerId} is in charge on plot ${plotId}, which their job does not allow`);
    }
    if (kind === 'module' && module && plot && replacesId === null && plot.moduleIds.length >= (levelTable?.moduleSlots[plot.level - 1] ?? 0)) {
      problems.push(`plot ${plotId} gets ${module.id} without a free slot`);
    }
  }
  for (const { plotId, coins, goods, workDone, workTicks } of world.projects) {
    if (!isCount(coins) || !isCount(workDone) || !isCount(workTicks)) {
      problems.push(`the project on plot ${plotId} has ${coins} coins and ${workDone} of ${workTicks} ticks`);
    }
    for (const [id, quantity] of Object.entries(goods)) {
      if (!isCount(quantity) || !itemIds.has(id)) {
        problems.push(`the project on plot ${plotId} holds ${quantity} of ${id}`);
      }
    }
  }
  const builderIds = new Set<string>(
    content.activities.filter(({ effect }) => effect?.id === 'build_project').map(({ id }) => id),
  );
  const builders = world.people.filter(
    ({ activityId }) => activityId !== null && builderIds.has(activityId),
  ).length;
  if (builders > (world.projects.length > 0 ? MAX_BUILDERS : 0)) {
    problems.push(`${builders} people are building ${world.projects.length} projects`);
  }
  return problems;
}

/** What people do fits the parties they belong to, and nothing is beyond its limits. */
function findExpeditionProblems(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];
  const dungeons = new Map(content.dungeons.map((dungeon) => [dungeon.id, dungeon]));
  for (const [id, pressure] of Object.entries(world.dungeonPressure)) {
    const maxPressure = dungeons.get(id as DungeonId)?.maxPressure;
    if (maxPressure === undefined) {
      problems.push(`pressure refers to unknown ${id}`);
    } else if (!isCount(pressure) || pressure > maxPressure) {
      problems.push(`the pressure of ${id} is ${pressure}`);
    }
  }
  for (const { id, dungeonId, reward } of world.bounties) {
    if (!dungeons.has(dungeonId)) {
      problems.push(`bounty ${id} refers to unknown ${dungeonId}`);
    }
    if (!isCount(reward) || reward === 0) {
      problems.push(`bounty ${id} holds ${reward} coins`);
    }
  }
  const idsWithEffect = (effectId: string): Set<string> =>
    new Set(content.activities.filter(({ effect }) => effect?.id === effectId).map(({ id }) => id));
  const musterIds = idsWithEffect('join_party');
  const awayIds = idsWithEffect('be_away');
  const waiting = new Set(world.bounties.flatMap(({ volunteerIds }) => volunteerIds));
  const away = new Set(world.expeditions.flatMap(({ partyIds }) => partyIds));
  for (const { id, alive, activityId, injuredTicks } of world.people) {
    if (!isCount(injuredTicks)) {
      problems.push(`person ${id} is injured for ${injuredTicks} ticks`);
    }
    if (!alive && (activityId !== null || injuredTicks > 0)) {
      problems.push(`person ${id} is dead but still does or suffers something`);
    }
    if (
      activityId !== null &&
      (musterIds.has(activityId) !== waiting.has(id) || awayIds.has(activityId) !== away.has(id))
    ) {
      problems.push(`person ${id} does ${activityId}, which does not fit their party`);
    }
  }
  const living = world.people.filter(({ alive }) => alive).length;
  // Of everyone who ever lived here, because the archive makes the list of people shorter.
  if (living < Math.min(SAFE_VILLAGE_SIZE, world.nextPersonId - 1)) {
    problems.push(`only ${living} people are left`);
  }
  return problems;
}

/** Nothing grows beyond its limits, and everything people have exists in content. */
function findGrowthProblems(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];
  const idsOf = (entries: readonly { readonly id: string }[]): Set<string> =>
    new Set(entries.map(({ id }) => id));
  const trainable = idsOf([...content.stats, ...content.skills]);
  const giftIds = idsOf(content.gifts);
  const perkIds = idsOf(content.perks);
  const { base, perPoint, squareDivisor } = content.progression.xpCurve;
  if (world.chronicle.length > MILESTONES_KEPT) {
    problems.push(`the chronicle holds ${world.chronicle.length} milestones`);
  }
  for (const person of world.people) {
    const { id, level, stats, skills, giftId, giftRevealed } = person;
    for (const [name, { value, xp }] of Object.entries({ level, ...stats, ...skills })) {
      if (name !== 'level' && !trainable.has(name)) {
        problems.push(`person ${id} has unknown ${name}`);
      }
      const cost = base + perPoint * value + Math.floor((value * value) / squareDivisor);
      if (!isCount(value) || value < 1 || value > VALUE_MAX || !isCount(xp) || xp >= cost) {
        problems.push(`person ${id} has ${name} at ${value} with ${xp} experience`);
      }
    }
    if ((giftId === null && giftRevealed) || (giftId !== null && !giftIds.has(giftId))) {
      problems.push(`person ${id} has the gift ${giftId}, revealed: ${giftRevealed}`);
    }
    if (new Set(person.perkIds).size !== person.perkIds.length || person.perkIds.some((perk) => !perkIds.has(perk))) {
      problems.push(`person ${id} has unknown perks, or one twice: ${person.perkIds.join(', ')}`);
    }
    if (Object.values(person.deeds).some((count) => count !== undefined && !isCount(count))) {
      problems.push(`person ${id} has deeds that cannot be counted`);
    }
  }
  return problems;
}

/** Limits, order and references of what people need, feel, remember and give as reasons. */
function findMindProblems(world: Readonly<WorldState>, content: ContentPack): string[] {
  const problems: string[] = [];
  const contentIds = new Set<string>(
    [
      ...content.needs,
      ...content.traits,
      ...content.jobs,
      ...content.routines,
      ...content.dungeons,
      ...content.recipes,
      ...content.items,
      ...content.buildings,
      ...content.modules,
    ].map(({ id }) => id),
  );
  const companyIds = new Set(
    content.activities.filter(({ needsCompany }) => needsCompany).map(({ id }) => id),
  );
  const present = new Set(world.people.map(({ id }) => id));
  const everKnown = knownIds(world);

  const check = (person: Person): void => {
    const report = (problem: string): void => {
      problems.push(`person ${person.id} ${problem}`);
    };
    for (const [id, level] of Object.entries(person.needs)) {
      if (!isCount(level) || level > NEED_MAX) {
        report(`has ${id} at ${level}`);
      }
    }
    const reasons = [...person.reasons, ...(person.lastRefusal?.reasons ?? [])];
    const references = [
      ...Object.keys(person.needs),
      ...person.traits,
      person.routineId,
      ...reasons.map(({ contentId }) => contentId),
    ];
    for (const id of references) {
      if (id !== null && !contentIds.has(id)) {
        report(`refers to unknown ${id}`);
      }
    }
    const checkOthers = (known: ReadonlySet<number>, ids: readonly (number | null)[]): void => {
      for (const id of ids) {
        if (id !== null && (id === person.id || !known.has(id))) {
          report(`refers to themselves or to unknown person ${id}`);
        }
      }
    };
    checkOthers(present, [
      person.companionId,
      ...person.relationships.map(({ personId }) => personId),
    ]);
    // These may also be about someone in the archive.
    checkOthers(everKnown, [...reasons, ...person.memories].map(({ personId }) => personId));
    if (person.activityId !== null && companyIds.has(person.activityId) !== (person.companionId !== null)) {
      report(`does ${person.activityId} with companion ${person.companionId}`);
    }
    if (
      person.reasons.length > REASONS_KEPT ||
      (person.lastRefusal?.reasons.length ?? 0) > REASONS_KEPT ||
      person.memories.length > MEMORIES_KEPT
    ) {
      report('keeps too many reasons or memories');
    }
    let previousTick = 0;
    for (const { tick } of person.memories) {
      if (tick < previousTick || tick > world.tick) {
        report(`has a memory of tick ${tick} out of order or in the future`);
      }
      previousTick = tick;
    }
    let previousId = 0;
    for (const { personId, feeling } of person.relationships) {
      if (personId <= previousId) {
        report(`has relationship ${personId} out of order or duplicated`);
      }
      previousId = personId;
      if (!Number.isSafeInteger(feeling) || Math.abs(feeling) > FEELING_MAX) {
        report(`feels ${feeling} for person ${personId}`);
      }
    }
  };
  world.people.forEach(check);
  return problems;
}

export interface EconomyCounts {
  /** Pieces of work that were finished, and those that ran out of materials. */
  readonly crafted: number;
  readonly skipped: number;
  readonly caravans: number;
}

export interface VillageCounts {
  readonly built: number;
  readonly events: number;
  readonly newcomers: number;
  readonly tierChanges: number;
  readonly upgraded: number;
  readonly installed: number;
  /** Of those installed, the ones that replaced another. */
  readonly swapped: number;
  readonly removed: number;
  /** Works that stopped because the person in charge died or lost their job. */
  readonly stopped: number;
  /** Days on which a building did not get its upkeep. */
  readonly unpaid: number;
}

export interface HistoryCounts {
  readonly archived: number;
  /** Earned by anyone who is still in the village. */
  readonly perks: number;
  /** The best value in any skill so far. */
  readonly bestSkill: number;
}

export interface RunResult {
  /** Tick reached: the full length, or the tick that broke a rule. */
  readonly ticks: number;
  readonly commands: number;
  /** People alive at the end. */
  readonly living: number;
  /** How many expeditions ended in which way. */
  readonly outcomes: Readonly<Record<ExpeditionOutcome, number>>;
  readonly economy: EconomyCounts;
  readonly village: VillageCounts;
  readonly history: HistoryCounts;
  /** Null when a tick broke a rule, because broken state may not be hashable. */
  readonly hash: string | null;
  readonly problems: readonly string[];
}

type StartSimulation = (source: WorldOptions | SavedGame) => Simulation;

const COMMAND_INTERVAL = 97;

/**
 * A fixed script, so an uninterrupted run and a reloaded one receive the same orders.
 * Some are refused on purpose, such as dismissing someone who holds no job.
 */
function scriptedCommand(
  tick: number,
  personIds: readonly number[],
  jobIds: readonly JobId[],
  dungeonIds: readonly DungeonId[],
): Command | null {
  if (tick % COMMAND_INTERVAL !== 0) {
    return null;
  }
  const turn = tick / COMMAND_INTERVAL;
  // Only people who are still in the village: orders about the archived are refused at once.
  const personId = personIds[(turn * 3) % Math.max(personIds.length, 1)] ?? 0;
  const jobId = jobIds[turn % Math.max(jobIds.length, 1)];
  const mandate = {
    mandateScope: (['village', 'crew', 'self'] as const)[turn % 3] ?? 'self',
    budgetCap: turn % 14,
    riskTolerance: ([0, 1, 2] as const)[(turn >> 2) % 3] ?? 1,
  };
  // Dismissals are rarer, so that chains of office have time to grow.
  const kind = personIds.length === 0 ? 0 : turn % 8;
  if (kind === 2 || kind === 6) {
    return { type: 'updateMandate', personId, ...mandate };
  }
  if ((kind === 3 || kind === 5) && jobId) {
    return { type: 'appoint', personId, jobId, ...mandate };
  }
  const dungeonId = dungeonIds[turn % Math.max(dungeonIds.length, 1)];
  if (kind === 1 && dungeonId) {
    const minPartySize = ((turn >> 3) % MAX_PARTY_SIZE) + 1;
    return { type: 'postBounty', dungeonId, reward: 20 + (turn % 50), minPartySize };
  }
  // Every other time. Some of these are away, done or cancelled already.
  if (kind === 4 && (turn >> 3) % 2 === 1) {
    return { type: 'cancelBounty', bountyId: (turn >> 3) + 1 };
  }
  return kind === 7
    ? { type: 'dismiss', personId }
    : { type: 'setWorkPriority', value: (tick * 7) % 101 };
}

const BUILD_INTERVAL = 131;

/**
 * The same for the land, in turns: zone a plot, build what belongs there, build something on the plot
 * after it, which may be refused, and now and then cancel. Each plot always gets the same zone.
 */
function scriptedBuild(
  tick: number,
  plotCount: number,
  zoneIds: readonly ZoneId[],
  buildings: readonly BuildingDef[],
): Command | null {
  if (tick % BUILD_INTERVAL !== 0 || plotCount === 0) {
    return null;
  }
  const turn = tick / BUILD_INTERVAL;
  const round = turn >> 2;
  const index = (round * 7) % plotCount;
  const plotId = index + 1;
  const zoneId = zoneIds[index % Math.max(zoneIds.length, 1)];
  const fitting = buildings.filter((building) => building.zoneId === zoneId);
  const building = fitting[round % Math.max(fitting.length, 1)];
  if (!zoneId || !building) {
    return null;
  }
  switch (turn % 4) {
    case 0:
      return { type: 'setZone', plotId, zoneId };
    case 1:
      return { type: 'queueBuild', plotId, buildingId: building.id };
    case 2:
      return { type: 'queueBuild', plotId: ((index + 1) % plotCount) + 1, buildingId: building.id };
    default:
      return round % 3 === 2 ? { type: 'cancelBuild', plotId } : null;
  }
}

const WORKS_INTERVAL = 149;
/** Every so often, whoever is in charge of works loses their job a little later. */
const DISMISSAL_INTERVAL = WORKS_INTERVAL * 20;
const DISMISSAL_DELAY = 70;

/**
 * A budget for someone, and then an upgrade or a module under them, in turns. A module that is there
 * already is taken out, and one that finds another there replaces it. Many are refused,
 * because whoever holds the job knows too little, does not want to, or there is no slot left.
 */
function scriptedWorks(
  { tick, plots, people, appointments, projects }: Readonly<WorldState>,
  buildings: readonly BuildingDef[],
  modules: readonly ModuleDef[],
): Command[] {
  if (tick % DISMISSAL_INTERVAL === DISMISSAL_DELAY) {
    const personId = projects.find(({ overseerId }) => overseerId !== null)?.overseerId ?? null;
    return personId === null ? [] : [{ type: 'dismiss', personId }];
  }
  if (tick % WORKS_INTERVAL !== 0) {
    return [];
  }
  const turn = tick / WORKS_INTERVAL;
  const upgradeOf = (id: BuildingId | null) => buildings.find((building) => building.id === id)?.upgrade;
  const raisable = plots.filter(({ buildingId }) => upgradeOf(buildingId));
  const plot = raisable[(turn >> 1) % Math.max(raisable.length, 1)];
  const fitting = modules.filter(({ play, attachesTo }) => play && attachesTo.some((place) => place === plot?.buildingId));
  const module = turn % 2 === 0 ? undefined : fitting[(turn >> 2) % Math.max(fitting.length, 1)];
  const upgrade = upgradeOf(plot?.buildingId ?? null);
  const jobIds: readonly string[] = (module ? module.installedBy : upgrade?.jobIds) ?? [];
  const skillId = module?.play?.skillId ?? upgrade?.skillId;
  const skillOf = (wanted: number): number =>
    (skillId && people.find(({ id }) => id === wanted)?.skills[skillId]?.value) ?? 0;
  const [overseer] = appointments
    .filter(({ jobId }) => jobIds.includes(jobId))
    .sort((a, b) => skillOf(b.personId) - skillOf(a.personId));
  if (!plot || !overseer) {
    return [];
  }
  const { personId } = overseer;
  const order = (): Command => {
    if (!module) {
      return { type: 'queueUpgrade', plotId: plot.id, personId };
    }
    const moduleId = module.id;
    if (plot.moduleIds.includes(moduleId)) {
      return { type: 'queueRemoval', plotId: plot.id, moduleId, personId };
    }
    const [replacesId] = plot.moduleIds;
    return replacesId
      ? { type: 'queueSwap', plotId: plot.id, moduleId, replacesId, personId }
      : { type: 'queueModule', plotId: plot.id, moduleId, personId };
  };
  return [{ type: 'updateMandate', personId, mandateScope: 'village', budgetCap: 90, riskTolerance: 1 }, order()];
}

function countVillage({ districtReports }: Simulation): VillageCounts {
  const events = districtReports.filter((report) => report.type === 'event');
  const count = (wanted: string): number => districtReports.filter(({ type }) => type === wanted).length;
  return {
    built: count('built'),
    events: events.length,
    newcomers: events.filter(({ newcomer }) => newcomer !== null).length,
    tierChanges: count('tierChanged'),
    upgraded: count('upgraded'),
    installed: count('installed'),
    swapped: districtReports.filter((report) => report.type === 'installed' && report.replacedId !== null).length,
    removed: count('removed'),
    stopped: count('worksStopped'),
    unpaid: count('unpaid'),
  };
}

function countOutcomes({ expeditionReports }: Simulation): Record<ExpeditionOutcome, number> {
  const outcomes = { success: 0, retreat: 0, injury: 0, death: 0 };
  for (const report of expeditionReports) {
    if (report.type === 'returned') {
      outcomes[report.outcome] += 1;
    }
  }
  return outcomes;
}

function countEconomy({ economyReports }: Simulation): EconomyCounts {
  const count = (type: EconomyReport['type']): number =>
    economyReports.filter((report) => report.type === type).length;
  return { crafted: count('crafted'), skipped: count('craftSkipped'), caravans: count('caravan') };
}

/** Runs to `endTick`, checking the rules after every tick. Returns the first ones broken. */
function runChecked(simulation: Simulation, content: ContentPack, endTick: number): string[] {
  const jobIds = content.jobs.map(({ id }) => id).sort();
  const dungeonIds = content.dungeons.map(({ id }) => id).sort();
  const zoneIds = content.zones.map(({ id }) => id).sort();
  const buildings = [...content.buildings].sort((a, b) => (a.id < b.id ? -1 : 1));
  const modules = [...content.modules].sort((a, b) => (a.id < b.id ? -1 : 1));
  while (simulation.world.tick < endTick) {
    const { tick, people, plots } = simulation.world;
    for (const command of [
      scriptedCommand(tick, people.map(({ id }) => id), jobIds, dungeonIds),
      scriptedBuild(tick, plots.length, zoneIds, buildings),
      ...scriptedWorks(simulation.world, buildings, modules),
    ]) {
      if (command) {
        simulation.enqueue(command);
      }
    }
    simulation.advance(MS_PER_TICK);
    const violations = findViolations(simulation.world, content);
    if (violations.length > 0) {
      return violations.map((violation) => `tick ${simulation.world.tick}: ${violation}`);
    }
  }
  return [];
}

/**
 * Runs one world with scripted commands and checks the state rules after every
 * tick. Then checks that a replay of its command log, and a copy saved and
 * reloaded halfway with a command still waiting, both end in the same hash.
 */
export function checkRun(
  options: WorldOptions,
  ticks: number,
  start: StartSimulation = (source) => new Simulation(source),
): RunResult {
  if (!Number.isSafeInteger(ticks) || ticks < 2) {
    throw new RangeError(`A checked run needs at least 2 ticks, got ${ticks}`);
  }
  const { content } = options;
  const halfway = Math.floor(ticks / 2);
  const original = start(options);

  const result = (problems: readonly string[], hash: string | null): RunResult => ({
    ticks: original.world.tick,
    commands: original.commandLog.length,
    living: original.world.people.filter(({ alive }) => alive).length,
    outcomes: countOutcomes(original),
    economy: countEconomy(original),
    village: countVillage(original),
    history: {
      archived: original.world.archive.length,
      perks: original.world.people.reduce((sum, { perkIds }) => sum + perkIds.length, 0),
      bestSkill: original.world.bestSkill,
    },
    hash,
    problems,
  });

  const earlyProblems = runChecked(original, content, halfway);
  if (earlyProblems.length > 0) {
    return result(earlyProblems, null);
  }
  original.pause();
  original.enqueue({ type: 'setWorkPriority', value: 64 });
  const [someone] = original.world.people;
  if (someone) {
    original.enqueue({ type: 'dismiss', personId: someone.id });
  }
  const save = original.exportSave();
  original.resume();
  const lateProblems = runChecked(original, content, ticks);
  if (lateProblems.length > 0) {
    return result(lateProblems, null);
  }

  const problems: string[] = [];
  const compare = (name: string, actual: Simulation, expected: Simulation): void => {
    if (actual.hash() !== expected.hash()) {
      problems.push(`${name}: hash ${actual.hash()} differs from ${expected.hash()}`);
    }
  };

  compare('replay from the start', replay(options, original.commandLog, ticks), original);

  const reloaded = start({ save, content });
  const reloadName = `save and reload at tick ${halfway}`;
  if (reloaded.exportSave() !== save) {
    problems.push(`${reloadName}: saving again gives different text`);
  }
  reloaded.resume();
  const reloadedProblems = runChecked(reloaded, content, ticks);
  if (reloadedProblems.length > 0) {
    problems.push(...reloadedProblems.map((problem) => `${reloadName}: ${problem}`));
    return result(problems, original.hash());
  }
  compare(reloadName, reloaded, original);
  compare(
    `replay from the save at tick ${halfway}`,
    replay({ save, content }, reloaded.commandLog, ticks),
    reloaded,
  );
  return result(problems, original.hash());
}
