import type {
  ActivityId,
  BuildingId,
  ContentPack,
  DungeonId,
  GiftId,
  ItemId,
  JobId,
  ModuleId,
  NeedId,
  PerkId,
  RecipeId,
  RoutineId,
  SkillId,
  StatId,
  TierId,
  TraitId,
  ZoneId,
} from '@exiled-baron/content';
import { callOff, withdrawBounty } from './guild.ts';
import { canonicalize, hashState } from './hash.ts';
import { migrate, SAVE_VERSION } from './migrations.ts';
import type { Person, Reason } from './minds.ts';
import { endAppointment, personOf } from './office.ts';
import { withdrawProject } from './projects.ts';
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
  /** They were at it, so they do something else now. Nothing was used up. */
  | { readonly type: 'recipeRemoved'; readonly personId: number; readonly recipeId: RecipeId }
  | { readonly type: 'needRemoved'; readonly personId: number; readonly needId: NeedId }
  | { readonly type: 'traitRemoved'; readonly personId: number; readonly traitId: TraitId }
  | { readonly type: 'giftRemoved'; readonly personId: number; readonly giftId: GiftId }
  | { readonly type: 'perkRemoved'; readonly personId: number; readonly perkId: PerkId }
  /** Nobody has it any more. */
  | { readonly type: 'skillRemoved'; readonly id: SkillId | StatId }
  | { readonly type: 'routineRemoved'; readonly personId: number; readonly routineId: RoutineId }
  | { readonly type: 'jobRemoved'; readonly personId: number; readonly jobId: JobId }
  /** Its bounties were refunded, and everyone who was there came home. */
  | { readonly type: 'dungeonRemoved'; readonly dungeonId: DungeonId }
  /** It is gone from every plot, and projects for it were refunded in full. */
  | { readonly type: 'buildingRemoved'; readonly buildingId: BuildingId }
  /** It is gone from the building that had it. If it was not finished, its costs came back in full. */
  | { readonly type: 'moduleRemoved'; readonly plotId: number; readonly moduleId: ModuleId }
  /** Its plots have no zone now, or that of the building on them. */
  | { readonly type: 'zoneRemoved'; readonly zoneId: ZoneId }
  /** The settlement starts again from the smallest tier and rises on the next day. */
  | { readonly type: 'tierRemoved'; readonly tierId: TierId }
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
  const giftIds = idsOf(content.gifts);
  const perkIds = idsOf(content.perks);
  const dungeonIds = idsOf(content.dungeons);
  const recipeIds = idsOf(content.recipes);
  const itemIds = idsOf(content.items);
  const reasonSources = new Set([
    ...needIds,
    ...traitIds,
    ...routineIds,
    ...jobIds,
    ...dungeonIds,
    ...recipeIds,
    ...itemIds,
    ...idsOf(content.buildings),
    ...idsOf(content.modules),
  ]);
  const isKnownReason = ({ contentId }: Reason): boolean =>
    contentId === null || reasonSources.has(contentId);

  for (const person of world.people) {
    const { id: personId, activityId, recipeId, routineId } = person;
    if (activityId !== null && !activityIds.has(activityId)) {
      repairs.push({ type: 'activityRemoved', personId, activityId });
      dropActivity(person);
    } else if (recipeId !== null && !recipeIds.has(recipeId)) {
      repairs.push({ type: 'recipeRemoved', personId, recipeId });
      dropActivity(person);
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
    if (person.giftId !== null && !giftIds.has(person.giftId)) {
      repairs.push({ type: 'giftRemoved', personId, giftId: person.giftId });
      person.giftId = null;
      person.giftRevealed = false;
    }
    person.perkIds = person.perkIds.filter((perkId) => {
      const known = perkIds.has(perkId);
      if (!known) {
        repairs.push({ type: 'perkRemoved', personId, perkId });
      }
      return known;
    });
    for (const deed of Object.keys(person.deeds)) {
      if (deed.startsWith('dungeon.') && !dungeonIds.has(deed)) {
        Reflect.deleteProperty(person.deeds, deed);
      }
    }
    if (routineId !== null && !routineIds.has(routineId)) {
      repairs.push({ type: 'routineRemoved', personId, routineId });
      person.routineId = null;
    }
    person.reasons = person.reasons.filter(isKnownReason);
    if (person.lastRefusal) {
      person.lastRefusal.reasons = person.lastRefusal.reasons.filter(isKnownReason);
    }
  }
  dropRemovedSkills(world, content, repairs);
  const dungeons = new Set([
    ...Object.keys(world.dungeonPressure),
    ...world.bounties.map(({ dungeonId }) => dungeonId),
  ]);
  for (const dungeonId of [...dungeons].sort() as DungeonId[]) {
    if (!dungeonIds.has(dungeonId)) {
      repairs.push({ type: 'dungeonRemoved', dungeonId });
      Reflect.deleteProperty(world.dungeonPressure, dungeonId);
      for (const bounty of world.bounties.filter((entry) => entry.dungeonId === dungeonId)) {
        withdrawBounty(world, bounty);
      }
    }
  }
  // Without the activity nobody can wait or be away, so the bounty is simply open again.
  const hasNothingToDo = (personId: number): boolean =>
    personOf(world, personId).activityId === null;
  for (const { bountyId, partyIds } of [...world.expeditions]) {
    if (partyIds.some(hasNothingToDo)) {
      callOff(world, bountyId);
    }
  }
  for (const bounty of world.bounties) {
    bounty.volunteerIds = bounty.volunteerIds.filter((personId) => !hasNothingToDo(personId));
  }
  for (const { personId, jobId } of [...world.appointments]) {
    if (!jobIds.has(jobId)) {
      repairs.push({ type: 'jobRemoved', personId, jobId });
      endAppointment(world, personId, 'role_ended');
    }
  }
  dropRemovedDistricts(world, content, repairs);
  for (const itemId of Object.keys(world.stock).sort() as ItemId[]) {
    if (!itemIds.has(itemId)) {
      repairs.push({ type: 'itemRemoved', itemId, quantity: world.stock[itemId] ?? 0 });
      Reflect.deleteProperty(world.stock, itemId);
    }
  }
  const { marketPrice, priceHistory, lastCaravanVisit } = world;
  for (const byItem of [
    marketPrice,
    priceHistory,
    lastCaravanVisit?.bought ?? {},
    lastCaravanVisit?.sold ?? {},
    ...world.projects.map(({ goods }) => goods),
  ]) {
    for (const itemId of Object.keys(byItem)) {
      if (!itemIds.has(itemId)) {
        Reflect.deleteProperty(byItem, itemId);
      }
    }
  }
  return repairs;
}

/** The archive and the chronicle keep their IDs: they only say what once was. */
function dropRemovedSkills({ people }: WorldState, content: ContentPack, repairs: SaveRepair[]): void {
  const known = new Set<string>([...content.stats, ...content.skills].map(({ id }) => id));
  const removed = new Set<SkillId | StatId>();
  for (const { stats, skills } of people) {
    for (const progress of [stats, skills]) {
      for (const id of Object.keys(progress) as (SkillId | StatId)[]) {
        if (!known.has(id)) {
          removed.add(id);
          Reflect.deleteProperty(progress, id);
        }
      }
    }
  }
  for (const id of [...removed].sort()) {
    repairs.push({ type: 'skillRemoved', id });
  }
}

function dropRemovedDistricts(world: WorldState, content: ContentPack, repairs: SaveRepair[]): void {
  const { plots, projects } = world;
  const zoneOfBuilding = new Map(content.buildings.map(({ id, zoneId }) => [id, zoneId]));
  const buildingIds = new Set(
    [...plots, ...projects].flatMap(({ buildingId }) => (buildingId === null ? [] : [buildingId])),
  );
  for (const buildingId of [...buildingIds].sort()) {
    if (!zoneOfBuilding.has(buildingId)) {
      repairs.push({ type: 'buildingRemoved', buildingId });
      for (const project of projects.filter((entry) => entry.buildingId === buildingId)) {
        withdrawProject(world, project);
      }
      for (const plot of plots.filter((entry) => entry.buildingId === buildingId)) {
        plot.buildingId = null;
        plot.level = 1;
        plot.moduleIds = [];
        plot.wear = 0;
      }
    }
  }
  const moduleIds = new Set<string>(content.modules.map(({ id }) => id));
  for (const plot of plots) {
    plot.moduleIds = plot.moduleIds.filter((moduleId) => {
      const known = moduleIds.has(moduleId);
      if (!known) {
        repairs.push({ type: 'moduleRemoved', plotId: plot.id, moduleId });
      }
      return known;
    });
  }
  const isGone = (moduleId: ModuleId | null): boolean => moduleId !== null && !moduleIds.has(moduleId);
  for (const project of projects.filter(({ moduleId, replacesId }) => isGone(moduleId) || isGone(replacesId))) {
    // What was in the building already has been reported with its plot.
    if (project.kind === 'module' && project.moduleId !== null && isGone(project.moduleId)) {
      repairs.push({ type: 'moduleRemoved', plotId: project.plotId, moduleId: project.moduleId });
    }
    withdrawProject(world, project);
  }
  const zoneIds = new Set(plots.flatMap(({ zoneId }) => (zoneId === null ? [] : [zoneId])));
  for (const zoneId of [...zoneIds].sort()) {
    if (!content.zones.some(({ id }) => id === zoneId)) {
      repairs.push({ type: 'zoneRemoved', zoneId });
      for (const plot of plots.filter((entry) => entry.zoneId === zoneId)) {
        const buildingId =
          plot.buildingId ?? projects.find(({ plotId }) => plotId === plot.id)?.buildingId;
        plot.zoneId = (buildingId && zoneOfBuilding.get(buildingId)) ?? null;
      }
    }
  }
  const [firstTier] = content.tiers;
  if (firstTier && !content.tiers.some(({ id }) => id === world.tierId)) {
    repairs.push({ type: 'tierRemoved', tierId: world.tierId });
    world.tierId = firstTier.id;
  }
}

/** They pick something new on the next tick. */
function dropActivity(person: Person): void {
  person.activityId = null;
  person.recipeId = null;
  person.ticksRemaining = 0;
  person.companionId = null;
  person.reasons = [];
}
