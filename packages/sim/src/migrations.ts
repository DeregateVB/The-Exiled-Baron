/** Increase by one, with a migration below and an old-save test, whenever saved data changes shape. */
export const SAVE_VERSION = 1;

interface LooseSaveData {
  readonly world?: object;
}

/**
 * `MIGRATIONS[n]` turns version n data into version n + 1. Steps never change once
 * released, and use literal values rather than constants that may change later.
 */
const MIGRATIONS: readonly ((data: LooseSaveData) => LooseSaveData)[] = [
  // 0 (Batch 1) to 1: money and stock joined the world.
  (data) => ({ ...data, world: { ...data.world, treasury: 0, moneyIssued: 0, stock: {} } }),
];

/** Brings old data up to the current version. The result still needs checking. */
export function migrate(data: unknown, fromVersion: number): unknown {
  return MIGRATIONS.slice(fromVersion).reduce<LooseSaveData>(
    (current, step) => step(current),
    Object(data),
  );
}
