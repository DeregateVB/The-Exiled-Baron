import { type ArchivedPerson, DEATH_CAUSES, findHistoryProblems, knownIds } from './archive.ts';
import {
  type Appointment,
  findLineageProblems,
  LOYALTY_MAX,
  type Mandate,
  MANDATE_SCOPES,
  RISK_TOLERANCES,
} from './appointments.ts';
import { type Milestone, MILESTONE_CODES, MILESTONES_KEPT } from './chronicle.ts';
import type {
  AppointCommand,
  CancelBountyCommand,
  CancelBuildCommand,
  Command,
  DismissCommand,
  PostBountyCommand,
  QueueBuildCommand,
  QueueModuleCommand,
  QueueRemovalCommand,
  QueueSwapCommand,
  QueueUpgradeCommand,
  SetWorkPriorityCommand,
  SetZoneCommand,
  UpdateMandateCommand,
} from './commands.ts';
import { findDistrictProblems, type Plot, type Project, PROJECT_KINDS } from './district.ts';
import {
  type Bounty,
  type Expedition,
  findGuildProblems,
  MAX_PARTY_SIZE,
} from './guild.ts';
import { type CaravanVisit, PRICE_SAMPLES_KEPT } from './market.ts';
import {
  FEELING_MAX,
  type Memory,
  MEMORIES_KEPT,
  MEMORY_CODES,
  NEED_MAX,
  type Person,
  type Reason,
  REASON_CODES,
  REASONS_KEPT,
  type Refusal,
  type Relationship,
} from './minds.ts';
import { type Growth, type Progress, VALUE_MAX } from './progression.ts';
import { SaveError } from './save-error.ts';
import type { RngStreamName, WorldState } from './world.ts';

/** Everything a save must hold to continue a run exactly. */
export interface SaveData {
  readonly world: WorldState;
  /** Accepted but not yet applied, for example because the game is paused. */
  readonly pendingCommands: readonly Command[];
}

type Check = (value: unknown, path: string) => void;

function fail(path: string, expected: string): never {
  throw new SaveError('invalid-data', `Save data is invalid: ${path} must be ${expected}`);
}

const integer =
  (min: number, max: number): Check =>
  (value, path) => {
    if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) {
      fail(path, `an integer from ${min} to ${max}`);
    }
  };

const count = integer(0, Number.MAX_SAFE_INTEGER);
const uint32 = integer(0, 0xffff_ffff);

const text =
  (pattern: RegExp): Check =>
  (value, path) => {
    if (typeof value !== 'string' || !pattern.test(value)) {
      fail(path, `text matching ${pattern}`);
    }
  };

const oneOf =
  (values: readonly string[]): Check =>
  (value, path) => {
    if (!values.includes(value as string)) {
      fail(path, `one of ${values.join(', ')}`);
    }
  };

const flag: Check = (value, path) => {
  if (typeof value !== 'boolean') {
    fail(path, 'true or false');
  }
};

const nullable =
  (check: Check): Check =>
  (value, path) => {
    if (value !== null) {
      check(value, path);
    }
  };

const list =
  (item: Check, length?: number): Check =>
  (value, path) => {
    if (!Array.isArray(value) || (length !== undefined && value.length !== length)) {
      fail(path, length === undefined ? 'a list' : `a list of ${length}`);
    }
    value.forEach((entry, index) => item(entry, `${path}[${index}]`));
  };

function assertObject(value: unknown, path: string): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(path, 'an object');
  }
}

/** Exactly these fields, so state added without a save version bump cannot slip through. */
const object =
  <T>(fields: Record<keyof T & string, Check>): Check =>
  (value, path) => {
    assertObject(value, path);
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(fields, key)) {
        fail(`${path}.${key}`, 'absent: it is not a known field');
      }
    }
    for (const [key, check] of Object.entries<Check>(fields)) {
      check(value[key], `${path}.${key}`);
    }
  };

const quantities =
  (idPattern: RegExp, max = Number.MAX_SAFE_INTEGER): Check =>
  (value, path) => {
    assertObject(value, path);
    for (const [id, quantity] of Object.entries(value)) {
      text(idPattern)(id, `${path} key "${id}"`);
      integer(0, max)(quantity, `${path}.${id}`);
    }
  };

const atMost =
  (max: number, check: Check): Check =>
  (value, path) => {
    check(value, path);
    if ((value as unknown[]).length > max) {
      fail(path, `at most ${max} long`);
    }
  };

/** For lists of objects already checked one by one. */
const ascending =
  (field: string, check: Check): Check =>
  (value, path) => {
    check(value, path);
    const ids = (value as Record<string, number>[]).map((entry) => entry[field] ?? 0);
    if (ids.some((id, index) => index > 0 && id <= (ids[index - 1] ?? 0))) {
      fail(path, 'in ascending ID order without duplicates');
    }
  };

const personId = integer(1, Number.MAX_SAFE_INTEGER);

const atLeastOne = integer(1, Number.MAX_SAFE_INTEGER);
const bountyId = atLeastOne;
const points = integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
const reasons = atMost(
  REASONS_KEPT,
  list(
    object<Reason>({
      code: oneOf(REASON_CODES),
      contentId: nullable(text(/^(need|trait|job|routine|dungeon|recipe|item|building|module)\./)),
      personId: nullable(personId),
      points,
    }),
  ),
);

const jobId = text(/^job\./);
const perkIds = list(text(/^perk\./));
const giftId = nullable(text(/^gift\./));
const progress = object<Progress>({ value: integer(1, VALUE_MAX), xp: count });

const byId =
  (pattern: RegExp, check: Check): Check =>
  (value, path) => {
    assertObject(value, path);
    for (const [id, entry] of Object.entries(value)) {
      text(pattern)(id, `${path} key "${id}"`);
      check(entry, `${path}.${id}`);
    }
  };

const growth: Record<keyof Growth, Check> = {
  level: progress,
  stats: byId(/^stat\./, progress),
  skills: byId(/^skill\./, progress),
  potential: integer(1, VALUE_MAX),
  giftId,
  giftRevealed: flag,
  fatalReadyTick: count,
  perkIds,
  deeds: quantities(/^(deed|dungeon)\./),
};

const person = object<Person>({
  ...growth,
  joinedTick: nullable(count),
  diedTick: nullable(count),
  lastJobId: nullable(jobId),
  id: personId,
  alive: flag,
  name: nullable(text(/\S/)),
  activityId: nullable(text(/^activity\./)),
  recipeId: nullable(text(/^recipe\./)),
  ticksRemaining: count,
  companionId: nullable(personId),
  needs: quantities(/^need\./, NEED_MAX),
  traits: list(text(/^trait\./)),
  routineId: nullable(text(/^routine\./)),
  reasons,
  memories: atMost(
    MEMORIES_KEPT,
    list(
      object<Memory>({ tick: count, code: oneOf(MEMORY_CODES), personId: nullable(personId) }),
    ),
  ),
  relationships: ascending(
    'personId',
    list(object<Relationship>({ personId, feeling: integer(-FEELING_MAX, FEELING_MAX) })),
  ),
  purse: count,
  injuredTicks: count,
  lastRefusal: nullable(
    object<Refusal>({ tick: count, bountyId, points, chosenPoints: points, reasons }),
  ),
});

const dungeonId = text(/^dungeon\./);
const minPartySize = integer(1, MAX_PARTY_SIZE);

const bounty = object<Bounty>({
  id: bountyId,
  dungeonId,
  reward: atLeastOne,
  minPartySize,
  postedAtTick: count,
  volunteerIds: list(personId),
});

const expedition = object<Expedition>({
  bountyId,
  dungeonId,
  partyIds: list(personId),
  phase: oneOf(['travel', 'delve']),
  ticksRemaining: atLeastOne,
  omen: flag,
});

const mandate: Record<keyof Mandate, Check> = {
  mandateScope: oneOf(MANDATE_SCOPES),
  budgetCap: count,
  riskTolerance: integer(0, RISK_TOLERANCES.length - 1),
};

const appointment = object<Appointment>({
  personId,
  jobId,
  appointedById: nullable(personId),
  appointmentDepth: count,
  ...mandate,
  budgetSpent: count,
  loyalty: integer(0, LOYALTY_MAX),
  appointedAtTick: count,
});

const byItem = (check: Check): Check => byId(/^item\./, check);

const caravanVisit = object<CaravanVisit>({
  tick: count,
  bought: byItem(atLeastOne),
  coinsPaid: count,
  sold: byItem(atLeastOne),
  coinsEarned: count,
});

const plotId = atLeastOne;
const zoneId = text(/^zone\./);
const buildingId = text(/^building\./);
const moduleId = text(/^module\./);

const plot = object<Plot>({
  id: plotId,
  x: count,
  y: count,
  zoneId: nullable(zoneId),
  buildingId: nullable(buildingId),
  level: atLeastOne,
  moduleIds: list(moduleId),
  wear: count,
  roadTo: list(plotId),
  riverTo: list(plotId),
});

const project = object<Project>({
  plotId,
  kind: oneOf(PROJECT_KINDS),
  buildingId,
  moduleId: nullable(moduleId),
  replacesId: nullable(moduleId),
  overseerId: nullable(personId),
  coins: count,
  goods: byItem(atLeastOne),
  workDone: count,
  workTicks: atLeastOne,
});

const archivedPerson = object<ArchivedPerson>({
  id: personId,
  name: nullable(text(/\S/)),
  joinedTick: nullable(count),
  diedTick: count,
  cause: oneOf(DEATH_CAUSES),
  lastJobId: nullable(jobId),
  bestSkillId: nullable(text(/^skill\./)),
  bestSkillValue: integer(0, VALUE_MAX),
  perkIds,
  giftId,
  estate: count,
});

const milestone = object<Milestone>({
  tick: count,
  code: oneOf(MILESTONE_CODES),
  personId: nullable(personId),
  contentId: nullable(text(/^(building|dungeon|event|gift|module|perk|skill|tier)\./)),
  value: points,
});

const worldFields = object<WorldState>({
  seed: integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
  tick: count,
  workPriority: integer(0, 100),
  people: ascending('id', list(person)),
  nextPersonId: personId,
  archive: list(archivedPerson),
  chronicle: atMost(MILESTONES_KEPT, list(milestone)),
  bestSkill: integer(1, VALUE_MAX),
  appointments: list(appointment),
  rng: object<Record<RngStreamName, unknown>>({
    activity: list(uint32, 4),
    audit: list(uint32, 4),
    buildings: list(uint32, 4),
    caravan: list(uint32, 4),
    events: list(uint32, 4),
    expedition: list(uint32, 4),
    mind: list(uint32, 4),
    progression: list(uint32, 4),
    talk: list(uint32, 4),
  }),
  treasury: count,
  moneyIssued: count,
  stock: quantities(/^item\./),
  dungeonPressure: quantities(/^dungeon\./),
  bounties: list(bounty),
  nextBountyId: bountyId,
  expeditions: list(expedition),
  marketPrice: byItem(atLeastOne),
  priceHistory: byItem(atMost(PRICE_SAMPLES_KEPT, list(atLeastOne))),
  caravanReserve: count,
  nextCaravanTick: count,
  lastCaravanVisit: nullable(caravanVisit),
  plots: list(plot),
  projects: list(project),
  tierId: text(/^tier\./),
});

/** Also checks that everyone people refer to exists, and that the chain of office holds together. */
const world: Check = (value, path) => {
  worldFields(value, path);
  const { people, appointments, ...rest } = value as WorldState;
  const personIds = new Set(people.map(({ id }) => id));
  const everKnown = knownIds({ people, archive: rest.archive });
  people.forEach((owner, index) => {
    const isWrong = (known: ReadonlySet<number>, ids: readonly (number | null)[]): boolean =>
      ids.some((id) => id !== null && (id === owner.id || !known.has(id)));
    const present = [owner.companionId, ...owner.relationships.map((entry) => entry.personId)];
    const remembered = [
      ...owner.reasons,
      ...(owner.lastRefusal?.reasons ?? []),
      ...owner.memories,
    ].map((entry) => entry.personId);
    if (isWrong(personIds, present) || isWrong(everKnown, remembered)) {
      fail(`${path}.people[${index}]`, 'free of references to themselves or to unknown people');
    }
  });
  const [problem] = findLineageProblems(appointments, personIds);
  if (problem !== undefined) {
    fail(`${path}.appointments`, `a sound chain of office, but ${problem}`);
  }
  const [guildProblem] = findGuildProblems(rest, people, appointments);
  if (guildProblem !== undefined) {
    fail(`${path}.bounties`, `consistent with parties and people, but ${guildProblem}`);
  }
  const [historyProblem] = findHistoryProblems({ ...rest, people });
  if (historyProblem !== undefined) {
    fail(`${path}.archive`, `a sound history, but ${historyProblem}`);
  }
  const [districtProblem] = findDistrictProblems({ ...rest, appointments });
  if (districtProblem !== undefined) {
    fail(`${path}.plots`, `a sound village, but ${districtProblem}`);
  }
};

const commands: Record<Command['type'], Check> = {
  setWorkPriority: object<SetWorkPriorityCommand>({
    type: oneOf(['setWorkPriority']),
    value: integer(0, 100),
  }),
  appoint: object<AppointCommand>({ type: oneOf(['appoint']), personId, jobId, ...mandate }),
  dismiss: object<DismissCommand>({ type: oneOf(['dismiss']), personId }),
  updateMandate: object<UpdateMandateCommand>({
    type: oneOf(['updateMandate']),
    personId,
    ...mandate,
  }),
  postBounty: object<PostBountyCommand>({
    type: oneOf(['postBounty']),
    dungeonId,
    reward: atLeastOne,
    minPartySize,
  }),
  cancelBounty: object<CancelBountyCommand>({ type: oneOf(['cancelBounty']), bountyId }),
  setZone: object<SetZoneCommand>({ type: oneOf(['setZone']), plotId, zoneId }),
  queueBuild: object<QueueBuildCommand>({ type: oneOf(['queueBuild']), plotId, buildingId }),
  queueUpgrade: object<QueueUpgradeCommand>({ type: oneOf(['queueUpgrade']), plotId, personId }),
  queueModule: object<QueueModuleCommand>({
    type: oneOf(['queueModule']),
    plotId,
    moduleId,
    personId,
  }),
  queueSwap: object<QueueSwapCommand>({
    type: oneOf(['queueSwap']),
    plotId,
    moduleId,
    replacesId: moduleId,
    personId,
  }),
  queueRemoval: object<QueueRemovalCommand>({
    type: oneOf(['queueRemoval']),
    plotId,
    moduleId,
    personId,
  }),
  cancelBuild: object<CancelBuildCommand>({ type: oneOf(['cancelBuild']), plotId }),
};

const command: Check = (value, path) => {
  assertObject(value, path);
  const { type } = value;
  oneOf(Object.keys(commands))(type, `${path}.type`);
  commands[type as Command['type']](value, path);
};

const saveData = object<SaveData>({ world, pendingCommands: list(command) });

/** Checks structure only. Whether IDs still exist in content is settled after loading. */
export function assertSaveData(value: unknown): asserts value is SaveData {
  saveData(value, 'data');
}
