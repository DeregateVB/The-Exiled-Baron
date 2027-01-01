import type { Command } from './commands.ts';
import { SaveError } from './save-error.ts';
import type { Person, RngStreamName, WorldState } from './world.ts';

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
  (idPattern: RegExp): Check =>
  (value, path) => {
    assertObject(value, path);
    for (const [id, quantity] of Object.entries(value)) {
      text(idPattern)(id, `${path} key "${id}"`);
      count(quantity, `${path}.${id}`);
    }
  };

const person = object<Person>({
  id: integer(1, Number.MAX_SAFE_INTEGER),
  activityId: nullable(text(/^activity\./)),
  ticksRemaining: count,
});

const people: Check = (value, path) => {
  list(person)(value, path);
  const ids = (value as Person[]).map(({ id }) => id);
  if (ids.some((id, index) => index > 0 && id <= (ids[index - 1] ?? 0))) {
    fail(path, 'in ascending ID order without duplicates');
  }
};

const saveData = object<SaveData>({
  world: object<WorldState>({
    seed: integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    tick: count,
    workPriority: integer(0, 100),
    people,
    rng: object<Record<RngStreamName, unknown>>({ activity: list(uint32, 4) }),
    treasury: count,
    moneyIssued: count,
    stock: quantities(/^item\./),
  }),
  pendingCommands: list(
    object<Command>({ type: text(/^setWorkPriority$/), value: integer(0, 100) }),
  ),
});

/** Checks structure only. Whether IDs still exist in content is settled after loading. */
export function assertSaveData(value: unknown): asserts value is SaveData {
  saveData(value, 'data');
}
