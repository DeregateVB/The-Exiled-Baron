import type {
  ActivityId,
  ContentPack,
  ItemId,
  JobId,
  NeedId,
  RoutineId,
  TraitId,
} from '@exiled-baron/content';
import { removeAppointment } from './appointments.ts';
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
  | { readonly type: 'needRemoved'; readonly personId: number; readonly needId: NeedId }
  | { readonly type: 'traitRemoved'; readonly personId: number; readonly traitId: TraitId }
  | { readonly type: 'routineRemoved'; readonly personId: number; readonly routineId: RoutineId }
  | { readonly type: 'jobRemoved'; readonly personId: number; readonly jobId: JobId }
  | { readonly type: 'itemRemoved'; readonly itemId: ItemId; readonly quantity: number };

/**
 * Drops references to content that no longer exists, so removing an ID never
 * breaks an old save. Affected people pick a new activity on the next tick, and
 * those appointed by someone whose job is gone move up to the next patron.
 */
export function dropRemovedContent(world: WorldState, content: ContentPack): SaveRepair[] {
  const repairs: SaveRepair[] = [];
  const idsOf = (entries: readonly { readonly id: string }[]): Set<string> =>
    new Set(entries.map(({ id }) => id));
  const activityIds = idsOf(content.activities);
  const needIds = idsOf(content.needs);
  const traitIds = idsOf(content.traits);
  const routineIds = idsOf(content.routines);
  const jobIds = idsOf(content.jobs);
  const reasonSources = new Set([...needIds, ...traitIds, ...routineIds, ...jobIds]);

  for (const person of world.people) {
    const { id: personId, activityId, routineId } = person;
    if (activityId !== null && !activityIds.has(activityId)) {
      repairs.push({ type: 'activityRemoved', personId, activityId });
      person.activityId = null;
      person.ticksRemaining = 0;
      person.companionId = null;
      person.reasons = [];
    }
    for (const needId of Object.keys(person.needs).sort() as NeedId[]) {
      if (!needIds.has(needId)) {
        repairs.push({ type: 'needRemoved', personId, needId });
        Reflect.deleteProperty(person.needs, needId);
      }
    }
    person.traits = person.traits.filter((traitId) => {
      const known = traitIds.has(traitId);
      if (!known) {
        repairs.push({ type: 'traitRemoved', personId, traitId });
      }
      return known;
    });
    if (routineId !== null && !routineIds.has(routineId)) {
      repairs.push({ type: 'routineRemoved', personId, routineId });
      person.routineId = null;
    }
    person.reasons = person.reasons.filter(
      ({ contentId }) => contentId === null || reasonSources.has(contentId),
    );
  }
  for (const { personId, jobId } of [...world.appointments]) {
    if (!jobIds.has(jobId)) {
      repairs.push({ type: 'jobRemoved', personId, jobId });
      removeAppointment(world.appointments, personId);
    }
  }
  const itemIds = idsOf(content.items);
  for (const itemId of Object.keys(world.stock).sort() as ItemId[]) {
    if (!itemIds.has(itemId)) {
      repairs.push({ type: 'itemRemoved', itemId, quantity: world.stock[itemId] ?? 0 });
      Reflect.deleteProperty(world.stock, itemId);
    }
  }
  return repairs;
}
