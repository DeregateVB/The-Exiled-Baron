import type { ContentPack } from '../types.ts';
import { AFFINITIES, type Habitat, type List2, type List2Def, REGIONS, STATUS_TRIGGERS } from './types.ts';

/** Kinds of IDs that count as a reference even without the backticks that the texts put around them. */
const BARE_REFERENCE =
  /\b(?:boss|building|craft|dungeon|event|item|job|module|monster|rare|status|zone)\.[a-z][a-z0-9_]*/g;
const QUOTED_REFERENCE = /(?<=`)[a-z]+\.[A-Za-z0-9_-]+(?=`)/g;

/** Returns every problem found; an empty list means the list is valid. The pack has to be valid itself. */
export function validateList2(list: List2, pack: ContentPack): string[] {
  const problems: string[] = [];
  const statusIds = new Set<string>(list.statuses.map(({ id }) => id));
  /** Everything that already has an ID. Those of this list join as they are checked. */
  const seen = packIds(pack);
  const named = new Set([
    ...seen,
    ...[list.statuses, list.dungeons, list.monsters, list.bosses, list.rares, list.events].flatMap(
      (entries: readonly { readonly id: string }[]) => entries.map(({ id }) => id),
    ),
  ]);

  const checkId = (type: string, id: string): void => {
    if (!new RegExp(`^${type}\\.[a-z][a-z0-9_]*$`).test(id)) {
      problems.push(`${id}: ID must look like "${type}.lower_snake_case"`);
    }
    if (seen.has(id)) {
      problems.push(`${id}: duplicate ID`);
    }
    seen.add(id);
  };
  const checkTexts = (owner: string, texts: Readonly<Record<string, string>>): void => {
    for (const [field, text] of Object.entries(texts)) {
      if (text.trim() === '') {
        problems.push(`${owner}: ${field} is empty`);
      }
      if (text.includes('[Status')) {
        problems.push(`${owner}: ${field} holds a status tag, which belongs into statusIds`);
      }
      const references = [...text.matchAll(BARE_REFERENCE), ...text.matchAll(QUOTED_REFERENCE)];
      for (const id of new Set(references.map(([match]) => match))) {
        if (!named.has(id)) {
          problems.push(`${owner}: refers to unknown ${id}`);
        }
      }
    }
  };
  const checkDesign = (type: string, entry: List2Def<string>): void => {
    const { id, label, minRank, status, effect, failure, hook } = entry;
    checkId(type, id);
    checkTexts(id, { label, effect, failure, hook });
    if (!Number.isSafeInteger(minRank) || minRank < 1 || minRank > 999) {
      problems.push(`${id}: minRank must be a whole number from 1 to 999`);
    }
    if (!['planned', 'deferred'].includes(status)) {
      problems.push(`${id}: must be planned or deferred`);
    }
    for (const statusId of entry.statusIds) {
      if (!statusIds.has(statusId)) {
        problems.push(`${id}: refers to unknown ${statusId}`);
      }
    }
    if (new Set(entry.statusIds).size !== entry.statusIds.length) {
      problems.push(`${id}: names a status twice`);
    }
  };
  const checkHabitat = (owner: string, { affinity, region, places, also, floors }: Habitat): void => {
    if (affinity !== null && !AFFINITIES.includes(affinity)) {
      problems.push(`${owner}: unknown affinity ${affinity}`);
    }
    if (region !== null && !REGIONS.includes(region)) {
      problems.push(`${owner}: unknown region ${region}`);
    }
    if ((affinity === 'ubiquitous') !== (region === null)) {
      problems.push(`${owner}: has a region exactly if it is not ubiquitous`);
    }
    if (affinity === 'ubiquitous' && places.length === 0) {
      problems.push(`${owner}: is ubiquitous, but names no places`);
    }
    if (affinity !== 'preferred' && also.length > 0) {
      problems.push(`${owner}: only what prefers a region spills over`);
    }
    const allPlaces = [...places, ...also];
    if (new Set(allPlaces).size !== allPlaces.length || allPlaces.some((place) => place.trim() === '')) {
      problems.push(`${owner}: names an empty place, or one twice`);
    }
    if (floors) {
      const { from, to } = floors;
      if (region !== 'undercroft') {
        problems.push(`${owner}: only the Undercroft has floors`);
      }
      if (affinity === 'preferred' || affinity === 'ubiquitous') {
        problems.push(`${owner}: what is bound to floors must be strict`);
      }
      if (!Number.isSafeInteger(from) || from < 1 || (to !== null && (!Number.isSafeInteger(to) || to < from))) {
        problems.push(`${owner}: floors must be whole numbers from 1, the upper one first`);
      }
    }
  };

  for (const { id, label, meaning, trigger } of list.statuses) {
    checkId('status', id);
    checkTexts(id, { label, meaning });
    if (!STATUS_TRIGGERS.includes(trigger)) {
      problems.push(`${id}: unknown trigger ${trigger}`);
    }
  }
  for (const dungeon of list.dungeons) {
    checkDesign('dungeon', dungeon);
    checkHabitat(dungeon.id, dungeon.habitat);
    if (dungeon.habitat.affinity !== null) {
      problems.push(`${dungeon.id}: a dungeon has no affinity, because it stays where it is`);
    }
  }
  for (const [type, entries] of [
    ['monster', list.monsters],
    ['boss', list.bosses],
    ['rare', list.rares],
  ] as const) {
    for (const entry of entries) {
      checkDesign(type, entry);
      checkHabitat(entry.id, entry.habitat);
      if (entry.habitat.affinity === null) {
        problems.push(`${entry.id}: needs an affinity`);
      }
    }
  }
  for (const event of list.events) {
    checkDesign('event', event);
    checkTexts(event.id, { branch: event.branch });
  }
  return problems;
}

/** All permanent IDs of the content pack, playable or planned. */
function packIds(pack: ContentPack): Set<string> {
  const lists: readonly unknown[] = [...Object.values(pack), ...Object.values(pack.planned)];
  const entries = lists.filter(Array.isArray).flat() as readonly { readonly id: string }[];
  return new Set(entries.map(({ id }) => id));
}
