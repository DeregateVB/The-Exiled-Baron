import {
  type Appointment,
  findLineageProblems,
  LOYALTY_MAX,
  type Mandate,
  MANDATE_SCOPES,
  RISK_TOLERANCES,
} from './appointments.ts';
import type {
  AppointCommand,
  Command,
  DismissCommand,
  SetWorkPriorityCommand,
  UpdateMandateCommand,
} from './commands.ts';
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
  type Relationship,
} from './minds.ts';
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

const person = object<Person>({
  id: personId,
  name: nullable(text(/\S/)),
  activityId: nullable(text(/^activity\./)),
  ticksRemaining: count,
  companionId: nullable(personId),
  needs: quantities(/^need\./, NEED_MAX),
  traits: list(text(/^trait\./)),
  routineId: nullable(text(/^routine\./)),
  reasons: atMost(
    REASONS_KEPT,
    list(
      object<Reason>({
        code: oneOf(REASON_CODES),
        contentId: nullable(text(/^(need|trait|job|routine)\./)),
        personId: nullable(personId),
        points: integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
      }),
    ),
  ),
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
});

const jobId = text(/^job\./);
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

const worldFields = object<WorldState>({
  seed: integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
  tick: count,
  workPriority: integer(0, 100),
  people: ascending('id', list(person)),
  appointments: list(appointment),
  rng: object<Record<RngStreamName, unknown>>({
    activity: list(uint32, 4),
    audit: list(uint32, 4),
    mind: list(uint32, 4),
    talk: list(uint32, 4),
  }),
  treasury: count,
  moneyIssued: count,
  stock: quantities(/^item\./),
});

/** Also checks that everyone people refer to exists, and that the chain of office holds together. */
const world: Check = (value, path) => {
  worldFields(value, path);
  const { people, appointments } = value as WorldState;
  const personIds = new Set(people.map(({ id }) => id));
  people.forEach((owner, index) => {
    const others = [
      owner.companionId,
      ...[...owner.reasons, ...owner.memories, ...owner.relationships].map((entry) => entry.personId),
    ];
    if (others.some((id) => id !== null && (id === owner.id || !personIds.has(id)))) {
      fail(`${path}.people[${index}]`, 'free of references to themselves or to unknown people');
    }
  });
  const [problem] = findLineageProblems(appointments, personIds);
  if (problem !== undefined) {
    fail(`${path}.appointments`, `a sound chain of office, but ${problem}`);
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
