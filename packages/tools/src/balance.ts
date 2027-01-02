import type { BuildingId, ContentPack, ModuleId, ZoneId } from '@exiled-baron/content';
import { type Command, MS_PER_TICK, type Plot, Simulation, type WorksOption } from '@exiled-baron/sim';

/** `careful` keeps coins back for three days of upkeep and the next wages, `spender` spends everything at once. */
export type Player = 'careful' | 'spender';

export interface BalanceOptions {
  readonly content: ContentPack;
  readonly seed: number;
  readonly days: number;
  readonly player: Player;
  /** Never built, to see what the village is like without it. */
  readonly without?: BuildingId | null;
}

/** What a run came to. Sums and counts over the whole run unless it says otherwise. */
export interface BalanceRun {
  readonly days: number;
  /** Coins that reached the treasury, from wherever. */
  readonly income: number;
  /** Coins due for the buildings that cost upkeep from the first level on, with their modules. */
  readonly upkeepDue: number;
  /** Days on which one building was due upkeep, and those on which it got none. */
  readonly payments: number;
  readonly missed: number;
  readonly ruins: number;
  readonly talks: number;
  readonly quarrels: number;
  readonly brawlInjuries: number;
  /** How much people long for company, on average. */
  readonly loneliness: number;
  readonly poachings: number;
  readonly goodsPoached: number;
  readonly departures: number;
  readonly wins: number;
  readonly hides: number;
  /** Average over the days. */
  readonly hazard: number;
  readonly population: number;
  /** Day on which each of them first stood at this level. Missing if it never did. */
  readonly reached: Readonly<Record<string, number>>;
  /** Day on which each was installed for the first time. */
  readonly modules: Readonly<Record<ModuleId, number>>;
  /** At the end, the best of everyone in charge of something, per building. */
  readonly skill: Readonly<Record<BuildingId, number>>;
  readonly hash: string;
}

/** How often the player looks after the village. */
const DECISION_TICKS = 50;
const RESERVE_DAYS = 3;
const BOUNTY = { reward: 20, minPartySize: 1 } as const;
/** In this order, one per plot, each as soon as it can be paid for. */
const ORDER: readonly (readonly [number, BuildingId])[] = [
  [7, 'building.cottage'],
  [11, 'building.tavern'],
  [13, 'building.dismantle_yard'],
  [12, 'building.barracks'],
  [6, 'building.farmstead'],
  [9, 'building.cottage'],
  [4, 'building.watchtower'],
  [3, 'building.well'],
  [14, 'building.market_square'],
  [18, 'building.guild_hall'],
  [2, 'building.watchtower'],
  [19, 'building.smithy'],
  [1, 'building.cottage'],
  [5, 'building.farmstead'],
];

/** The ones this is about: they cost something every day, whatever their level. */
export const costlyBuildings = (content: ContentPack): BuildingId[] =>
  content.buildings.filter(({ levelTable }) => levelTable.upkeep[0] > 0).map(({ id }) => id);

/** Plays one world like a player would, and counts what the buildings do. The same options always give the same run. */
export function playBalance({ content, seed, days, player, without = null }: BalanceOptions): BalanceRun {
  const simulation = new Simulation({ seed, population: 10, content });
  const { world } = simulation;
  const costly = new Set<string>(costlyBuildings(content));
  const zoneOf = new Map(content.buildings.map(({ id, zoneId }) => [id, zoneId]));
  /** What people get from each other. */
  const needIds = Object.keys(content.activities.find(({ needsCompany, relief }) => needsCompany && Object.keys(relief).length > 0)?.relief ?? {});
  const wanted = ORDER.filter(([, id]) => id !== without && zoneOf.has(id));
  for (const [plotId, id] of wanted) {
    simulation.enqueue({ type: 'setZone', plotId, zoneId: zoneOf.get(id) as ZoneId });
  }

  const reached = new Map<string, number>();
  const modules = new Map<ModuleId, number>();
  const count = {
    income: 0, upkeepDue: 0, payments: 0, missed: 0, talks: 0, quarrels: 0, brawlInjuries: 0,
    longing: 0, longingSamples: 0, hazard: 0,
  };
  const endTick = days * content.ticksPerDay;
  while (world.tick < endTick) {
    const { tick, treasury } = world;
    if (tick % DECISION_TICKS === 0 && tick > 0) {
      decide(simulation, content, player, wanted).forEach((command) => {
        simulation.enqueue(command);
      });
    }
    const isPayday = tick > 0 && tick % content.ticksPerDay === 0;
    const upkeep = isPayday ? simulation.plotUpkeep() : [];
    const reports = simulation.districtReports.length;
    simulation.advance(MS_PER_TICK);

    count.income += Math.max(world.treasury - treasury, 0);
    if (isPayday) {
      count.hazard += simulation.villageStats().averageHazard;
      count.payments += upkeep.filter((coins) => coins > 0).length;
      upkeep.forEach((coins, index) => {
        count.upkeepDue += costly.has(world.plots[index]?.buildingId ?? '') ? coins : 0;
      });
    }
    for (const report of simulation.districtReports.slice(reports)) {
      const day = Math.floor(tick / content.ticksPerDay);
      const note = <K>(map: Map<K, number>, key: K): void => {
        map.set(key, map.get(key) ?? day);
      };
      if (report.type === 'unpaid') {
        count.missed += 1;
      } else if (report.type === 'built') {
        note(reached, `${report.buildingId} 1`);
      } else if (report.type === 'upgraded') {
        note(reached, `${report.buildingId} ${report.level}`);
      } else if (report.type === 'installed') {
        note(modules, report.moduleId);
      }
    }
    for (const { memories } of world.people) {
      for (let index = memories.length - 1; memories[index]?.tick === tick; index--) {
        const code = memories[index]?.code;
        count.talks += code === 'good_talk' || code === 'quarrel' ? 1 : 0;
        count.quarrels += code === 'quarrel' ? 1 : 0;
        count.brawlInjuries += code === 'brawl_injury' ? 1 : 0;
      }
    }
    if (tick % DECISION_TICKS === 0) {
      for (const { alive, needs } of world.people) {
        if (alive) {
          count.longing += needIds.reduce((sum, id) => sum + (needs[id as keyof typeof needs] ?? 0), 0);
          count.longingSamples += 1;
        }
      }
    }
  }

  const { districtReports, expeditionReports } = simulation;
  const isPoaching = new Set<string>(content.events.filter(({ effect }) => effect.id === 'lose_stock').map(({ id }) => id));
  const poachings = districtReports.flatMap((report) =>
    report.type === 'event' && isPoaching.has(report.eventId) ? [report.goodsLost] : [],
  );
  const wins = expeditionReports.flatMap((report) =>
    report.type === 'returned' && report.outcome === 'success' ? [report.loot] : [],
  );
  const total = (goods: Readonly<Record<string, number>>): number => Object.values(goods).reduce((sum, n) => sum + n, 0);
  return {
    days,
    income: count.income,
    upkeepDue: count.upkeepDue,
    payments: count.payments,
    missed: count.missed,
    ruins: world.chronicle.filter(({ code }) => code === 'building_ruined').length,
    // Both remember each talk.
    talks: count.talks / 2,
    quarrels: count.quarrels / 2,
    brawlInjuries: count.brawlInjuries,
    loneliness: Math.round(count.longing / Math.max(count.longingSamples, 1)),
    poachings: poachings.length,
    goodsPoached: poachings.reduce((sum, goods) => sum + total(goods), 0),
    departures: expeditionReports.filter(({ type }) => type === 'departed').length,
    wins: wins.length,
    hides: wins.reduce((sum, loot) => sum + (loot['item.hide'] ?? 0), 0),
    hazard: count.hazard / Math.max(days - 1, 1),
    population: simulation.villageStats().population,
    reached: Object.fromEntries(reached),
    modules: Object.fromEntries(modules),
    skill: Object.fromEntries(
      content.buildings.flatMap(({ id, upgrade }) => {
        const values = world.appointments
          .filter(({ jobId }) => upgrade?.jobIds.includes(jobId))
          .map(({ personId }) => world.people.find((person) => person.id === personId)?.skills[upgrade?.skillId ?? 'skill.none']?.value ?? 0);
        return upgrade ? [[id, Math.max(0, ...values)]] : [];
      }),
    ),
    hash: simulation.hash(),
  };
}

/** One thing at a time: a bounty if there is none, then a building, then an upgrade or a module. */
function decide(
  simulation: Simulation,
  content: ContentPack,
  player: Player,
  wanted: typeof ORDER,
): Command[] {
  const { world } = simulation;
  const upkeep = simulation.plotUpkeep().reduce((sum, coins) => sum + coins, 0);
  // Helpers get theirs before any building does.
  const wages = world.appointments.reduce(
    (sum, { jobId, appointedById }) =>
      sum + (appointedById === null ? 0 : (content.jobs.find(({ id }) => id === jobId)?.dailyWage ?? 0)),
    0,
  );
  const canPay = (coins: number, moreUpkeep = 0): boolean =>
    coins <= world.treasury - (player === 'careful' ? RESERVE_DAYS * (upkeep + moreUpkeep) + wages : 0);
  const hasGoods = (goods: readonly { readonly itemId: `item.${string}`; readonly quantity: number }[]): boolean =>
    goods.every(({ itemId, quantity }) => (world.stock[itemId] ?? 0) >= quantity);

  const [dungeon] = content.dungeons;
  if (dungeon && world.bounties.length === 0 && canPay(BOUNTY.reward)) {
    return [{ type: 'postBounty', dungeonId: dungeon.id, ...BOUNTY }];
  }
  if (world.projects.length > 0) {
    return [];
  }
  const vacancy = fillVacancy(simulation, content);
  if (vacancy) {
    return [vacancy];
  }
  const next = wanted.find(([plotId]) => world.plots[plotId - 1]?.buildingId === null);
  const building = content.buildings.find(({ id }) => id === next?.[1]);
  if (next && building) {
    return canPay(building.coinCost, building.levelTable.upkeep[0]) && hasGoods(building.stockCost)
      ? [{ type: 'queueBuild', plotId: next[0], buildingId: building.id }]
      : [];
  }
  const costly = new Set<string>(costlyBuildings(content));
  // What costs upkeep anyway comes first, and of that the lowest level.
  const plots = world.plots
    .filter(({ buildingId }) => buildingId !== null)
    .sort((a, b) => Number(costly.has(b.buildingId ?? '')) - Number(costly.has(a.buildingId ?? '')) || a.level - b.level || a.id - b.id);
  for (const plot of plots) {
    for (const option of simulation.worksOptions(plot)) {
      const order = option.kind !== 'remove' && option.replacesId === null ? orderWorks(simulation, content, plot, option, canPay, hasGoods) : null;
      if (order) {
        return order;
      }
    }
  }
  return [];
}

/** Without a guard captain or foreman nobody could take charge of works. The best of those without a job gets it. */
function fillVacancy({ world }: Simulation, content: ContentPack): Command | null {
  for (const { upgrade } of content.buildings) {
    for (const jobId of upgrade?.jobIds ?? []) {
      if (world.appointments.some((appointment) => appointment.jobId === jobId)) {
        continue;
      }
      const skillOf = (personId: number): number =>
        world.people.find(({ id }) => id === personId)?.skills[upgrade?.skillId ?? 'skill.none']?.value ?? 0;
      const [best] = world.people
        .filter(({ id, alive }) => alive && !world.appointments.some(({ personId }) => personId === id))
        .sort((x, y) => skillOf(y.id) - skillOf(x.id) || x.id - y.id);
      const start = content.cast.find(({ role }) => role?.jobId === jobId)?.role;
      if (best && start) {
        const { mandateScope, budgetCap, riskTolerance } = start;
        return { type: 'appoint', personId: best.id, jobId, mandateScope, budgetCap, riskTolerance };
      }
    }
  }
  return null;
}

/** Lends whoever would do it a budget for just this. Null if nobody would, or it costs too much. */
function orderWorks(
  { world }: Simulation,
  content: ContentPack,
  plot: Plot,
  { moduleId, candidates }: WorksOption,
  canPay: (coins: number, moreUpkeep: number) => boolean,
  hasGoods: (goods: readonly { readonly itemId: `item.${string}`; readonly quantity: number }[]) => boolean,
): Command[] | null {
  const candidate = candidates.find(({ blockedBy }) => blockedBy === null || blockedBy === 'over_budget_cap');
  const appointment = world.appointments.find(({ personId }) => personId === candidate?.personId);
  const building = content.buildings.find(({ id }) => id === plot.buildingId);
  const play = content.modules.find(({ id }) => id === moduleId)?.play;
  const numbers = moduleId === null ? building?.upgrade?.steps[plot.level - 1] : play;
  if (!appointment || !building || !numbers) {
    return null;
  }
  const levels = building.levelTable.upkeep;
  const moreUpkeep = play ? play.upkeep : (levels[plot.level] ?? 0) - (levels[plot.level - 1] ?? 0);
  if (!canPay(numbers.coinCost, moreUpkeep) || !hasGoods(numbers.stockCost)) {
    return null;
  }
  const { personId, mandateScope, budgetCap, budgetSpent, riskTolerance } = appointment;
  const mandate = { type: 'updateMandate', personId, mandateScope, riskTolerance } as const;
  return [
    { ...mandate, budgetCap: Math.max(budgetCap, budgetSpent + numbers.coinCost) },
    moduleId === null
      ? { type: 'queueUpgrade', plotId: plot.id, personId }
      : { type: 'queueModule', plotId: plot.id, moduleId, personId },
    { ...mandate, budgetCap },
  ];
}
