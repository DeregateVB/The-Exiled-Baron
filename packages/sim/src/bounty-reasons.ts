import { appointmentOf } from './appointments.ts';
import { type PlacedEffect, unguidedNerve } from './building-effects.ts';
import { BASE_READINESS, type Bounty, dangerOf, readinessOf } from './guild.ts';
import { clamp, type MemoryCode, type Person, type Reason, type ReasonCode } from './minds.ts';
import { personOf } from './office.ts';
import { statOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** What a share of any size comes close to. */
const MAX_REWARD_POINTS = 500;
/** With an empty purse, a share of this many coins is worth half of that. */
const HALF_REWARD_COINS = 10;
const POINTS_PER_STRENGTH = 10;
const MIN_DANGER_POINTS = -600;
const MAX_DANGER_POINTS = 200;
/** At this loyalty, it speaks neither for nor against a bounty. */
const NEUTRAL_LOYALTY = 50;
const POINTS_PER_LOYALTY = 2;

/** What the latest memory of each kind is worth for a day. */
const MEMORY_POINTS: readonly (readonly [MemoryCode, ReasonCode, number])[] = [
  ['ally_died', 'recent_ally_death', -400],
  ['expedition_retreated', 'recent_retreat', -150],
  ['expedition_won', 'recent_win', 100],
  ['friend_injured', 'recent_ally_injury', -100],
  ['injured', 'recent_injury', -250],
  ['party_not_formed', 'recent_no_party', -600],
];

/** What speaks for or against a bounty, besides everything that counts for any activity. */
export function weighBounty(
  world: WorldState,
  content: SimContent,
  person: Person,
  { dungeonId, reward, minPartySize, volunteerIds }: Bounty,
  placed: readonly PlacedEffect[],
): Reason[] {
  const reasons: Reason[] = [];
  const add = (code: ReasonCode, points: number, about: Partial<Reason> = {}): void => {
    reasons.push({ code, contentId: null, personId: null, ...about, points });
  };

  // The more coins someone has already, the less they care for more.
  const share = Math.floor(reward / minPartySize);
  add('reward', Math.floor((MAX_REWARD_POINTS * share) / (share + HALF_REWARD_COINS + person.purse)));

  const dungeon = content.dungeonById.get(dungeonId);
  if (dungeon) {
    // They know who is waiting, and expect nothing special from whoever is still missing.
    const others = volunteerIds.reduce(
      (sum, id) => sum + readinessOf(world, content, personOf(world, id), dungeonId),
      (minPartySize - volunteerIds.length - 1) * BASE_READINESS,
    );
    const margin = readinessOf(world, content, person, dungeonId) + others - dangerOf(world, dungeon);
    // Nerve makes them see the danger as smaller than it is.
    const nerve =
      statOf(content, person, 'stat.nerve', { tick: world.tick, dungeonId }) +
      unguidedNerve(world, placed, person);
    const points = margin * POINTS_PER_STRENGTH + nerve;
    add('danger', clamp(points, MIN_DANGER_POINTS, MAX_DANGER_POINTS), {
      contentId: dungeonId,
    });
  }

  const appointment = appointmentOf(world.appointments, person.id);
  if (appointment) {
    add('allegiance', (appointment.loyalty - NEUTRAL_LOYALTY) * POINTS_PER_LOYALTY, {
      personId: appointment.appointedById,
    });
  }
  for (const [memoryCode, code, points] of MEMORY_POINTS) {
    const last = person.memories.findLast((memory) => memory.code === memoryCode);
    if (last && world.tick - last.tick < content.ticksPerDay) {
      add(code, points, { personId: last.personId });
    }
  }
  return reasons;
}
