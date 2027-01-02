import { effectsWith, placeEffects, sumOf } from './building-effects.ts';
import { isAway } from './guild.ts';
import { changeFeeling, type Person, remember } from './minds.ts';
import { effectsOf } from './progression.ts';
import { nextInt } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

const QUARREL_PERCENT = 15;
const GOOD_TALK_FEELING = 5;
const QUARREL_FEELING = -12;

/** Settles how time spent together went. Both remember it, and each takes it in their own way. */
export function finishTalk(world: WorldState, content: SimContent, a: Person, b: Person): void {
  const placed = placeEffects(world, content);
  const percent = QUARREL_PERCENT + sumOf(effectsWith(placed, 'quarrel_chance'), (effect) => effect.percent);
  const quarrel = nextInt(world.rng.talk, 1, 100) <= percent;
  const settlings = quarrel ? effectsWith(placed, 'settle_quarrels') : [];
  const change = quarrel
    ? settlings.reduce(
        (feeling, { feelingPercent }) => Math.trunc((feeling * (100 - feelingPercent)) / 100),
        QUARREL_FEELING,
      )
    : GOOD_TALK_FEELING;
  for (const [person, other] of [
    [a, b],
    [b, a],
  ] as const) {
    const warmth = person.traits.reduce(
      (sum, id) => sum + (content.traitById.get(id)?.warmth ?? 0),
      0,
    );
    const envy = effectsOf(content, other).reduce(
      (sum, effect) => sum + (effect.id === 'peer_feeling' ? effect.points : 0),
      0,
    );
    changeFeeling(person, other.id, change + warmth + envy);
    remember(person, {
      tick: world.tick,
      code: quarrel ? 'quarrel' : 'good_talk',
      personId: other.id,
    });
  }
  for (const { injuryPercent, injuredTicks } of settlings) {
    if (nextInt(world.rng.buildings, 1, 100) <= injuryPercent) {
      // Whoever they talked to may have left on an expedition since.
      const isSecond = nextInt(world.rng.buildings, 0, 1) === 1 && !isAway(world, b.id);
      const [loser, winner] = isSecond ? [b, a] : [a, b];
      loser.injuredTicks = Math.max(loser.injuredTicks, injuredTicks);
      remember(loser, { tick: world.tick, code: 'brawl_injury', personId: winner.id });
    }
  }
}
