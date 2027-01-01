import type { ActivityId, ContentPack, ItemId } from '@exiled-baron/content';
import { canonicalize, hashState } from './hash.ts';
import { migrate, SAVE_VERSION } from './migrations.ts';
import { SaveError } from './save-error.ts';
import { assertSaveData, type SaveData } from './save-schema.ts';
import type { WorldState } from './world.ts';

const SAVE_FORMAT = 'exiled-baron-save';

/** Writes save text. The same data always gives the same text. */
export function encodeSave(data: SaveData): string {
  // A save that could not be loaded again must never replace a good one.
  assertSaveData(data);
  const checksum = hashState({ version: SAVE_VERSION, data });
  return canonicalize({ format: SAVE_FORMAT, version: SAVE_VERSION, checksum, data });
}

/** Reads save text of any supported version. Throws SaveError if it cannot be used. */
export function decodeSave(text: string): SaveData {
  const { version, checksum, data } = parseEnvelope(text);
  if (version > SAVE_VERSION) {
    throw new SaveError(
      'newer-version',
      `Save version ${version} is newer than this game supports (${SAVE_VERSION})`,
    );
  }
  // Checked against the data as written, so it also covers what a migration reads.
  if (!matchesChecksum(checksum, { version, data })) {
    throw new SaveError('checksum-mismatch', 'The save is damaged: its checksum does not match');
  }
  const current = migrate(data, version);
  assertSaveData(current);
  return current;
}

interface Envelope {
  readonly version: number;
  readonly checksum: unknown;
  readonly data: unknown;
}

function parseEnvelope(text: string): Envelope {
  let parsed: unknown;
  try {
    // Some editors add a byte order mark, which JSON.parse refuses.
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new SaveError('not-a-save', 'The text is not valid JSON');
  }
  const { format, version, checksum, data } = Object(parsed) as Record<string, unknown>;
  if (format !== SAVE_FORMAT || !Number.isSafeInteger(version) || (version as number) < 0) {
    throw new SaveError('not-a-save', 'The text is not an Exiled Baron save');
  }
  return { version: version as number, checksum, data };
}

function matchesChecksum(checksum: unknown, content: unknown): boolean {
  try {
    return hashState(content) === checksum;
  } catch {
    // Values that saves never contain, such as fractions, cannot be hashed.
    return false;
  }
}

/** Something a save referred to that content no longer has. */
export type SaveRepair =
  | { readonly type: 'activityRemoved'; readonly personId: number; readonly activityId: ActivityId }
  | { readonly type: 'itemRemoved'; readonly itemId: ItemId; readonly quantity: number };

/**
 * Drops references to content that no longer exists, so removing an ID never
 * breaks an old save. Affected people pick a new activity on the next tick.
 */
export function dropRemovedContent(world: WorldState, content: ContentPack): SaveRepair[] {
  const repairs: SaveRepair[] = [];
  const activityIds = new Set(content.activities.map(({ id }) => id));
  for (const person of world.people) {
    const { id: personId, activityId } = person;
    if (activityId !== null && !activityIds.has(activityId)) {
      repairs.push({ type: 'activityRemoved', personId, activityId });
      person.activityId = null;
      person.ticksRemaining = 0;
    }
  }
  const itemIds = new Set(content.items.map(({ id }) => id));
  for (const itemId of Object.keys(world.stock).sort() as ItemId[]) {
    if (!itemIds.has(itemId)) {
      repairs.push({ type: 'itemRemoved', itemId, quantity: world.stock[itemId] ?? 0 });
      Reflect.deleteProperty(world.stock, itemId);
    }
  }
  return repairs;
}
