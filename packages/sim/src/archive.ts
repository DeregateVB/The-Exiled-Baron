import type { GiftId, JobId, PerkId, SkillId } from '@exiled-baron/content';
import { chronicle } from './chronicle.ts';
import { bestSkillOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Permanent codes. Expeditions are the only way to die so far. */
export const DEATH_CAUSES = ['expedition'] as const;
export type DeathCause = (typeof DEATH_CAUSES)[number];

/** What is kept of someone who died a while ago. */
export interface ArchivedPerson {
  readonly id: number;
  readonly name: string | null;
  /** When they came to live here, 0 if they were there from the start. Null if nobody knows any more. */
  readonly joinedTick: number | null;
  readonly diedTick: number;
  readonly cause: DeathCause;
  /** The job they held when they died. Null also if nobody knows any more. */
  readonly lastJobId: JobId | null;
  readonly bestSkillId: SkillId | null;
  /** 0 without a best skill. */
  readonly bestSkillValue: number;
  readonly perkIds: readonly PerkId[];
  readonly giftId: GiftId | null;
  /** Coins that went from their purse to the treasury. */
  readonly estate: number;
}

/**
 * A day after their death, people move to the archive. Their coins go to the treasury, so none are
 * lost or made. Memories of them stay, because their ID is never used again; feelings do not.
 */
export function runArchive(world: WorldState, content: SimContent): void {
  const { people, tick } = world;
  const due = people.filter(
    ({ id, diedTick }) =>
      diedTick !== null &&
      tick - diedTick >= content.ticksPerDay &&
      // Someone may still be finishing what they did together.
      !people.some(({ companionId }) => companionId === id),
  );
  for (const person of due) {
    const { id, name, joinedTick, diedTick, lastJobId, perkIds, giftId, purse: estate } = person;
    const best = bestSkillOf(person);
    world.treasury += estate;
    people.splice(people.indexOf(person), 1);
    world.archive.push({
      id,
      name,
      joinedTick,
      diedTick: diedTick ?? tick,
      cause: 'expedition',
      lastJobId,
      bestSkillId: best?.id ?? null,
      bestSkillValue: best?.value ?? 0,
      perkIds: [...perkIds],
      giftId,
      estate,
    });
    for (const { relationships } of people) {
      const index = relationships.findIndex(({ personId }) => personId === id);
      if (index !== -1) {
        relationships.splice(index, 1);
      }
    }
    chronicle(world, 'person_archived', { personId: id, value: estate });
  }
}

/** Everyone who ever lived here. Memories, reasons and the chronicle may name any of them. */
export function knownIds({ people, archive }: Pick<WorldState, 'people' | 'archive'>): Set<number> {
  return new Set([...people, ...archive].map(({ id }) => id));
}

/** Lists every broken rule about the dead, the archive and the chronicle. */
export function findHistoryProblems(
  world: Pick<
    WorldState,
    'tick' | 'people' | 'nextPersonId' | 'archive' | 'chronicle' | 'bestSkill'
  >,
): string[] {
  const { tick, people, nextPersonId, archive, chronicle: milestones, bestSkill } = world;
  const problems: string[] = [];
  const known = knownIds(world);
  const present = new Set(people.map(({ id }) => id));
  const gone = new Set(archive.map(({ id }) => id));
  if (gone.size !== archive.length || archive.some(({ id }) => present.has(id))) {
    problems.push('someone is in the village and in the archive, or archived twice');
  }
  if (known.size !== nextPersonId - 1 || known.has(0) || Math.max(0, ...known) >= nextPersonId) {
    problems.push(`${known.size} people are known, but ${nextPersonId - 1} IDs were given out`);
  }
  for (const person of people) {
    const { id, alive, diedTick, joinedTick } = person;
    if (alive !== (diedTick === null) || (diedTick ?? 0) > tick || (joinedTick ?? 0) > tick) {
      problems.push(`person ${id} came at ${joinedTick} and died at ${diedTick}, which cannot be`);
    }
    if ((bestSkillOf(person)?.value ?? 1) > bestSkill) {
      problems.push(`person ${id} is better than the best skill of ${bestSkill}`);
    }
  }
  for (const { id, diedTick, joinedTick } of archive) {
    if (diedTick > tick || (joinedTick ?? 0) > diedTick) {
      problems.push(`archived person ${id} came at ${joinedTick} and died at ${diedTick}`);
    }
  }
  let previousTick = 0;
  for (const { tick: since, code, personId } of milestones) {
    if (since < previousTick || since > tick) {
      problems.push(`${code} at tick ${since} is out of order or in the future`);
    }
    previousTick = since;
    if (personId !== null && !known.has(personId)) {
      problems.push(`${code} names unknown person ${personId}`);
    }
  }
  return problems;
}
