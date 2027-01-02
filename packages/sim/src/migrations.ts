import { createRngStream, nextInt, type RngState } from './rng.ts';

/** Increase by one, with a migration below and an old-save test, whenever saved data changes shape. */
export const SAVE_VERSION = 10;

interface LooseSaveData {
  readonly world?: object;
}

/** The starting cast as it was when version 2 was released. Content may change later; this must not. */
const VERSION_2_CAST = [
  ['Osric', ['trait.hardworking'], 'routine.village_day'],
  ['Berta', ['trait.gruff', 'trait.hardworking'], 'routine.village_day'],
  ['Wat', ['trait.hearty_eater'], 'routine.village_day'],
  ['Ida', ['trait.sociable'], 'routine.village_day'],
  ['Gerold', ['trait.gruff'], 'routine.village_day'],
  ['Runa', [], 'routine.night_watch'],
  ['Tilda', ['trait.sociable'], 'routine.village_day'],
  ['Hob', ['trait.lazy'], 'routine.village_day'],
  ['Marek', ['trait.hearty_eater', 'trait.lazy'], 'routine.village_day'],
  ['Elsbeth', ['trait.hardworking', 'trait.sociable'], 'routine.village_day'],
] as const;

/** Holder, job, patron, depth, scope. */
const VERSION_2_ROLES = [
  [1, 'job.steward', null, 0, 'village'],
  [2, 'job.foreman', 1, 1, 'crew'],
  [3, 'job.farmhand', 2, 2, 'self'],
  [4, 'job.farmhand', 2, 2, 'self'],
  [5, 'job.guard_captain', null, 0, 'crew'],
  [6, 'job.guard', 5, 1, 'self'],
] as const;

/**
 * `MIGRATIONS[n]` turns version n data into version n + 1. Steps never change once
 * released, and use literal values rather than constants that may change later.
 */
const MIGRATIONS: readonly ((data: LooseSaveData) => LooseSaveData)[] = [
  // 0 (Batch 1) to 1: money and stock joined the world.
  (data) => ({ ...data, world: { ...data.world, treasury: 0, moneyIssued: 0, stock: {} } }),
  // 1 to 2 (Batch 5): people got minds, and the first ten became the starting cast with its roles.
  (data) => ({ ...data, world: addMinds(Object(data.world)) }),
  // 2 to 3 (Batch 6): roles got budgets, risk and loyalty, and people a purse.
  (data) => ({ ...data, world: addMandates(Object(data.world)) }),
  // 3 to 4 (Batch 7): bounties, expeditions and a dungeon joined the world, and people can be hurt or die.
  (data) => ({ ...data, world: addGuild(Object(data.world)) }),
  // 4 to 5 (Batch 8): goods got prices, people can craft, and a caravan comes by.
  (data) => ({ ...data, world: addMarket(Object(data.world)) }),
  // 5 to 6 (Batch 9): the village got land, buildings, a tier, and events.
  (data) => ({ ...data, world: addDistricts(Object(data.world)) }),
  // 6 to 7 (Batch 10): people got stats, skills and gifts, and the village a chronicle and an archive.
  (data) => ({ ...data, world: addProgression(Object(data.world)) }),
  // 7 to 8 (Batch 11): buildings got a level and slots for modules.
  (data) => ({ ...data, world: addBuildingLevels(Object(data.world)) }),
  // 8 to 9 (Batch 12): buildings wear out, can be raised and fitted out, and do things by chance.
  (data) => ({ ...data, world: addWorks(Object(data.world)) }),
  // 9 to 10 (Batch 13): a new module can take the place of another.
  (data) => ({ ...data, world: addReplacements(Object(data.world)) }),
];

function addMinds(world: Record<string, unknown>): object {
  const { seed, tick, rng } = world;
  const people: readonly unknown[] = Array.isArray(world['people']) ? world['people'] : [];
  // Roles are given from person 1 on without gaps, so every patron is there.
  const roles = VERSION_2_ROLES.filter(([personId]) => personId <= people.length);
  return {
    ...world,
    people: people.map((person, index) => {
      const [name, traits, routineId] = VERSION_2_CAST[index] ?? [null, [], null];
      const role = roles.find(([personId]) => personId === index + 1);
      return {
        ...Object(person),
        name,
        companionId: null,
        needs: {},
        traits: [...traits],
        routineId,
        reasons: [],
        memories: role ? [{ tick, code: 'appointed', personId: role[2] }] : [],
        relationships: [],
      };
    }),
    appointments: roles.map(
      ([personId, jobId, appointedById, appointmentDepth, mandateScope]) => ({
        personId,
        jobId,
        appointedById,
        appointmentDepth,
        mandateScope,
        appointedAtTick: tick,
      }),
    ),
    rng: {
      ...Object(rng),
      mind: createRngStream(seed as number, 'mind'),
      talk: createRngStream(seed as number, 'talk'),
    },
  };
}

/** Coins per day for roles from before there were budgets, by mandate scope. */
const VERSION_3_BUDGETS: Readonly<Record<string, number>> = { village: 12, crew: 6, self: 0 };

function entries(value: unknown): Record<string, unknown>[] {
  return (Array.isArray(value) ? value : []).map((entry) => Object(entry));
}

function addMandates(world: Record<string, unknown>): object {
  const { seed, people, appointments, rng } = world;
  return {
    ...world,
    people: entries(people).map((person) => ({ ...person, purse: 0 })),
    appointments: entries(appointments).map((appointment) => ({
      ...appointment,
      budgetCap: VERSION_3_BUDGETS[String(appointment['mandateScope'])] ?? 0,
      budgetSpent: 0,
      riskTolerance: 1,
      loyalty: 50,
    })),
    rng: { ...Object(rng), audit: createRngStream(seed as number, 'audit') },
  };
}

function addGuild(world: Record<string, unknown>): object {
  const { seed, people, rng } = world;
  return {
    ...world,
    people: entries(people).map((person) => ({
      ...person,
      alive: true,
      injuredTicks: 0,
      lastRefusal: null,
    })),
    dungeonPressure: { 'dungeon.thornwald_cellar': 0 },
    bounties: [],
    nextBountyId: 1,
    expeditions: [],
    rng: { ...Object(rng), expedition: createRngStream(seed as number, 'expedition') },
  };
}

/** Base prices when version 5 was released. */
const VERSION_5_PRICES: Readonly<Record<string, number>> = {
  'item.grain': 1,
  'item.hide': 2,
  'item.iron_blade': 30,
  'item.iron_ingot': 8,
  'item.leather': 6,
  'item.rough_ore': 3,
};
const VERSION_5_CARAVAN_TICKS = 2400;

function addMarket(world: Record<string, unknown>): object {
  const { seed, tick, people, rng } = world;
  return {
    ...world,
    people: entries(people).map((person) => ({ ...person, recipeId: null })),
    marketPrice: { ...VERSION_5_PRICES },
    priceHistory: Object.fromEntries(
      Object.entries(VERSION_5_PRICES).map(([id, price]) => [id, [price]]),
    ),
    // Empty until the first visit, so that no coins appear out of a migration.
    caravanReserve: 0,
    nextCaravanTick: (tick as number) + VERSION_5_CARAVAN_TICKS,
    lastCaravanVisit: null,
    rng: { ...Object(rng), caravan: createRngStream(seed as number, 'caravan') },
  };
}

/** The land as it was when version 6 was released: pairs of plots that a road or river links. */
const VERSION_6_COLUMNS = 5;
const VERSION_6_PLOTS = 20;
const VERSION_6_ROADS = [[6, 7], [7, 8], [8, 9], [9, 10], [8, 13], [13, 18]] as const;
const VERSION_6_RIVERS = [[5, 10], [10, 15], [15, 20]] as const;
const VERSION_6_LONGHOUSE_PLOT = 8;

function addDistricts(world: Record<string, unknown>): object {
  const { seed, rng } = world;
  const linkedTo = (id: number, links: readonly (readonly [number, number])[]): number[] =>
    links
      .filter((link) => link.includes(id))
      .map(([a, b]) => (a === id ? b : a))
      .sort((a, b) => a - b);
  return {
    ...world,
    plots: Array.from({ length: VERSION_6_PLOTS }, (_, index) => {
      const id = index + 1;
      const hasLonghouse = id === VERSION_6_LONGHOUSE_PLOT;
      return {
        id,
        x: index % VERSION_6_COLUMNS,
        y: Math.floor(index / VERSION_6_COLUMNS),
        zoneId: hasLonghouse ? 'zone.housing' : null,
        buildingId: hasLonghouse ? 'building.longhouse' : null,
        roadTo: linkedTo(id, VERSION_6_ROADS),
        riverTo: linkedTo(id, VERSION_6_RIVERS),
      };
    }),
    projects: [],
    tierId: 'tier.hamlet',
    rng: { ...Object(rng), events: createRngStream(seed as number, 'events') },
  };
}

/** What people were able to do and had been given when version 7 was released. */
const VERSION_7_STATS = ['stat.agility', 'stat.dexterity', 'stat.luck', 'stat.strength', 'stat.vitality'];
const VERSION_7_SKILLS = [
  'skill.appraising',
  'skill.blade',
  'skill.carpentry',
  'skill.scouting',
  'skill.shield',
  'skill.smithing',
  'skill.stewardship',
  'skill.survival',
  'skill.tanning',
  'skill.teaching',
];
const VERSION_7_GIFTS = [
  'gift.beast_tongue',
  'gift.golden_eye',
  'gift.iron_gut',
  'gift.prodigy_spark',
  'gift.quiet_hands',
  'gift.second_heartbeat',
];
const VERSION_7_GIFT_PERCENT = 30;
/** Weight, lowest and highest ceiling. The weights add up to 100. */
const VERSION_7_CEILINGS = [[50, 40, 79], [30, 80, 149], [14, 150, 299], [5, 300, 499], [1, 500, 749]] as const;
/** What someone has practised in their job. */
const VERSION_7_JOB_SKILLS: Readonly<Record<string, readonly string[]>> = {
  'job.artisan': ['skill.smithing', 'skill.tanning'],
  'job.farmhand': ['skill.survival', 'skill.tanning'],
  'job.foreman': ['skill.carpentry', 'skill.teaching'],
  'job.guard': ['skill.blade', 'skill.shield'],
  'job.guard_captain': ['skill.blade', 'skill.shield'],
  'job.steward': ['skill.appraising', 'skill.stewardship'],
};

/** Nobody knows what happened before, so there are no deeds, perks or milestones. */
function addProgression(world: Record<string, unknown>): object {
  const { seed, tick, people, appointments, expeditions, rng } = world;
  const stream = createRngStream(seed as number, 'progression');
  const jobOf = new Map(
    entries(appointments).map(({ personId, jobId }) => [personId, String(jobId)]),
  );
  const grown = entries(people).map((person) => {
    const memories = entries(person['memories']);
    const tickOf = (code: string): unknown =>
      memories.findLast((memory) => memory['code'] === code)?.['tick'] ?? null;
    return {
      ...person,
      ...version7Growth(stream, VERSION_7_JOB_SKILLS[jobOf.get(person['id']) ?? ''] ?? []),
      joinedTick: tickOf('arrived'),
      diedTick: person['alive'] === false ? (tickOf('died') ?? tick) : null,
      lastJobId: null,
    };
  });
  const values = grown.flatMap(({ skills }) => Object.values(skills).map(({ value }) => value));
  return {
    ...world,
    people: grown,
    nextPersonId: Math.max(0, ...grown.map((person) => Number(Object(person)['id']))) + 1,
    archive: [],
    chronicle: [],
    bestSkill: Math.max(1, ...values),
    expeditions: entries(expeditions).map((expedition) => ({ ...expedition, omen: false })),
    rng: { ...Object(rng), progression: stream },
  };
}

function version7Growth(stream: RngState, practised: readonly string[]) {
  let draw = nextInt(stream, 1, 100);
  const [, lowest, highest] =
    VERSION_7_CEILINGS.find(([weight]) => (draw -= weight) <= 0) ?? VERSION_7_CEILINGS[0];
  const potential = nextInt(stream, lowest, highest);
  const isGifted = nextInt(stream, 1, 100) <= VERSION_7_GIFT_PERCENT;
  const roll = (min: number, max: number) => ({ value: nextInt(stream, min, max), xp: 0 });
  return {
    level: { value: 1, xp: 0 },
    potential,
    giftId: isGifted ? VERSION_7_GIFTS[nextInt(stream, 0, VERSION_7_GIFTS.length - 1)] : null,
    giftRevealed: false,
    fatalReadyTick: 0,
    perkIds: [],
    deeds: {},
    stats: Object.fromEntries(VERSION_7_STATS.map((id) => [id, roll(5, 20)])),
    skills: Object.fromEntries(
      VERSION_7_SKILLS.map((id) => [id, practised.includes(id) ? roll(18, 29) : roll(3, 12)]),
    ),
  };
}

function addBuildingLevels(world: Record<string, unknown>): object {
  return {
    ...world,
    plots: entries(world['plots']).map((plot) => ({ ...plot, level: 1, moduleIds: [] })),
  };
}

/** All works so far were new buildings, which nobody but the player is in charge of. */
function addWorks(world: Record<string, unknown>): object {
  return {
    ...world,
    plots: entries(world['plots']).map((plot) => ({ ...plot, wear: 0 })),
    projects: entries(world['projects']).map((project) => ({
      ...project,
      kind: 'build',
      moduleId: null,
      overseerId: null,
    })),
    rng: { ...Object(world['rng']), buildings: createRngStream(world['seed'] as number, 'buildings') },
  };
}

/** So far every module went into a free slot. */
function addReplacements(world: Record<string, unknown>): object {
  return {
    ...world,
    projects: entries(world['projects']).map((project) => ({ ...project, replacesId: null })),
  };
}

/** Brings old data up to the current version. The result still needs checking. */
export function migrate(data: unknown, fromVersion: number): unknown {
  return MIGRATIONS.slice(fromVersion).reduce<LooseSaveData>(
    (current, step) => step(current),
    Object(data),
  );
}
