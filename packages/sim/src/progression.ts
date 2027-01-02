import type {
  DeedCount,
  DeedId,
  DungeonId,
  EffectCondition,
  GiftId,
  PerkId,
  PersonEffect,
  SkillId,
  StatId,
  Training,
} from '@exiled-baron/content';
import { chronicle } from './chronicle.ts';
import { clamp, feelingFor, FRIENDLY_FEELING, type Person } from './minds.ts';
import { nextInt, type RngState } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** Levels, stats, skills and ceilings run from 1 to this. */
export const VALUE_MAX = 999;

/** How far something has grown. */
export interface Progress {
  value: number;
  /** Towards the next point. 0 at the ceiling. */
  xp: number;
}

/** What a person is able to do, and how far they can still get. */
export interface Growth {
  /** Grows with everything they learn. */
  readonly level: Progress;
  /** One that is missing counts as 1. */
  readonly stats: Record<StatId, Progress>;
  readonly skills: Record<SkillId, Progress>;
  /** The ceiling for all of these, before gifts. The player never sees it. */
  potential: number;
  giftId: GiftId | null;
  /** Whether anyone knows about the gift. */
  giftRevealed: boolean;
  /** From this tick on, `on_fatal` can save them (again). */
  fatalReadyTick: number;
  /** In the order in which they were earned. */
  perkIds: PerkId[];
  /** What perks and gifts wait for. */
  readonly deeds: Partial<Record<DeedId, number>>;
}

/** What an effect may depend on. */
export interface EffectContext {
  readonly tick: number;
  /** Where they are, or think of going. */
  readonly dungeonId?: DungeonId;
  /** Whom it is about. */
  readonly towards?: Person;
}

type Trainable = StatId | SkillId;

const isSkill = (id: Trainable): id is SkillId => id.startsWith('skill.');

/** Draws what someone is born with. `known` are skills they are good at from the start. */
export function rollGrowth(
  rng: RngState,
  content: SimContent,
  known: Readonly<Record<SkillId, number>> = {},
): Growth {
  const { ceilings, giftPercent, startStat, startSkill } = content.progression;
  let draw = nextInt(rng, 1, ceilings.reduce((sum, { weight }) => sum + weight, 0));
  const range = ceilings.find(({ weight }) => (draw -= weight) <= 0);
  if (!range) {
    throw new Error('Content has no ceilings');
  }
  const potential = nextInt(rng, range.min, range.max);
  const isGifted = nextInt(rng, 1, 100) <= giftPercent && content.gifts.length > 0;
  const gift = isGifted ? content.gifts[nextInt(rng, 0, content.gifts.length - 1)] : undefined;
  const stats: Growth['stats'] = {};
  for (const { id } of content.stats) {
    stats[id] = { value: nextInt(rng, startStat.min, startStat.max), xp: 0 };
  }
  const skills: Growth['skills'] = {};
  for (const { id } of content.skills) {
    const value = nextInt(rng, startSkill.min, startSkill.max);
    skills[id] = { value: Math.max(value, known[id] ?? 0), xp: 0 };
  }
  return {
    level: { value: 1, xp: 0 },
    stats,
    skills,
    potential,
    giftId: gift?.id ?? null,
    giftRevealed: false,
    fatalReadyTick: 0,
    perkIds: [],
    deeds: {},
  };
}

/** One skill in which someone from elsewhere has a head start. */
export function rollTalent(rng: RngState, content: SimContent): Record<SkillId, number> {
  const { talent } = content.progression;
  const skill = content.skills[nextInt(rng, 0, Math.max(content.skills.length - 1, 0))];
  return skill ? { [skill.id]: nextInt(rng, talent.min, talent.max) } : {};
}

/** Everything that traits, a gift and perks do. Nothing else in the engine knows their IDs. */
export function effectsOf(content: SimContent, { traits, giftId, perkIds }: Person): PersonEffect[] {
  return [
    ...traits.flatMap((id) => content.traitById.get(id)?.effects ?? []),
    ...(giftId === null ? [] : (content.giftById.get(giftId)?.effects ?? [])),
    ...perkIds.flatMap((id) => content.perkById.get(id)?.effects ?? []),
  ];
}

function applies(person: Person, when: EffectCondition | null, context: EffectContext): boolean {
  switch (when?.id) {
    case undefined:
      return true;
    case 'in_dungeon':
      return context.dungeonId === when.dungeonId;
    case 'ally_harmed':
      return person.memories.some(
        ({ code, tick }) =>
          (code === 'ally_died' || code === 'friend_injured') && context.tick - tick < when.ticks,
      );
    case 'towards_stranger':
      return (
        context.towards !== undefined && feelingFor(person, context.towards.id) < FRIENDLY_FEELING
      );
  }
}

/** First all flat changes, then all percentages together, rounded down. */
function modify(
  content: SimContent,
  person: Person,
  statId: Trainable,
  base: number,
  context: EffectContext,
): number {
  let flat = 0;
  let percent = 100;
  for (const effect of effectsOf(content, person)) {
    if (effect.id === 'modify_stat' && effect.statId === statId && applies(person, effect.when, context)) {
      if (effect.mode === 'flat') {
        flat += effect.value;
      } else {
        percent += effect.value;
      }
    }
  }
  return Math.floor(((base + flat) * Math.max(percent, 0)) / 100) + 0;
}

function progressOf(person: Person, id: Trainable): Progress | undefined {
  return isSkill(id) ? person.skills[id] : person.stats[id];
}

/** The weighted average of what a derived stat depends on. 0 if it depends on nothing. */
function scoreOf(
  content: SimContent,
  person: Person,
  sources: Readonly<Record<Trainable, number>>,
  context: EffectContext,
): number {
  let sum = 0;
  let weights = 0;
  for (const [id, weight] of Object.entries(sources) as [Trainable, number][]) {
    sum += statOf(content, person, id, context) * weight;
    weights += weight;
  }
  return weights === 0 ? 0 : Math.floor(sum / weights);
}

/** A stat, a skill or a derived stat, with everything that changes it. */
export function statOf(
  content: SimContent,
  person: Person,
  id: Trainable,
  context: EffectContext,
): number {
  const derived = isSkill(id) ? undefined : content.derivedStatById.get(id);
  if (derived) {
    const score = scoreOf(content, person, derived.sources, context);
    return modify(content, person, id, derived.base + Math.floor((score * derived.percent) / 100), context);
  }
  // Content without this stat or skill has no use for it.
  return content.trainableIds.includes(id)
    ? clamp(modify(content, person, id, progressOf(person, id)?.value ?? 1, context), 1, VALUE_MAX)
    : 0;
}

/** What a value multiplies strength by, in percent: it doubles every 100 points. */
export function powerOf({ progression: { powerSteps } }: SimContent, value: number): number {
  const step = Math.floor(value / 100);
  const from = powerSteps[step] ?? 100;
  const to = powerSteps[step + 1] ?? from;
  return from + Math.floor(((to - from) * (value % 100)) / 100);
}

/** What someone can do in a fight with what their job brings. */
export function strengthOf(
  content: SimContent,
  person: Person,
  jobStrength: number,
  context: EffectContext,
): number {
  const sources = content.derivedStatById.get('stat.readiness')?.sources ?? {};
  const power = powerOf(content, scoreOf(content, person, sources, context));
  const trained = Math.floor((jobStrength * power) / content.progression.referencePower);
  const strength = modify(content, person, 'stat.readiness', trained, context);
  const percent =
    100 + statOf(content, person, 'stat.crit', context) + statOf(content, person, 'stat.armour_pen', context);
  return Math.floor((strength * percent) / 100);
}

/** Experience from this value to the next. */
export function xpCost({ progression: { xpCurve } }: Pick<SimContent, 'progression'>, value: number): number {
  const { base, perPoint, squareDivisor } = xpCurve;
  return base + perPoint * value + Math.floor((value * value) / squareDivisor);
}

/** The position of a value's rank, from 0. */
function rankIndex({ ranks }: SimContent, value: number): number {
  return ranks.findLastIndex(({ minValue }) => minValue <= value);
}

export function ceilingOf(content: SimContent, person: Person): number {
  const extra = effectsOf(content, person).reduce(
    (sum, effect) => sum + (effect.id === 'modify_ceiling' ? effect.points : 0),
    0,
  );
  return clamp(person.potential + extra, 1, VALUE_MAX);
}

function grow(content: SimContent, progress: Progress, ceiling: number, xp: number): void {
  progress.xp += xp;
  while (progress.value < ceiling && progress.xp >= xpCost(content, progress.value)) {
    progress.xp -= xpCost(content, progress.value);
    progress.value += 1;
  }
  if (progress.value >= ceiling) {
    progress.xp = 0;
  }
}

/** The best skill of anyone who ever lived here decides which ranks are news. */
function noteRank(
  world: WorldState,
  content: SimContent,
  personId: number,
  skillId: SkillId,
  before: number,
  value: number,
): void {
  const rank = rankIndex(content, value);
  if (rank <= rankIndex(content, before)) {
    return;
  }
  if (rank > rankIndex(content, world.bestSkill) || content.ranks[rank]?.alwaysNews) {
    chronicle(world, 'tier_reached', { personId, contentId: skillId, value });
  }
}

/**
 * Someone learns from what they finished. Among `fellows`, who did it with them, the best one of a
 * higher rank in a skill teaches it, which means more experience for both.
 */
export function train(
  world: WorldState,
  content: SimContent,
  person: Person,
  training: Training,
  fellows: readonly Person[] = [],
): void {
  const ceiling = ceilingOf(content, person);
  const effects = effectsOf(content, person);
  let learned = 0;
  for (const id of content.trainableIds) {
    const xp = training[id] ?? 0;
    if (xp === 0) {
      continue;
    }
    const progress = ensureProgress(person, id);
    const before = progress.value;
    let percent = 100;
    for (const effect of effects) {
      if (effect.id === 'skill_gain' && before < effect.belowValue) {
        percent += effect.percent;
      }
    }
    if (isSkill(id)) {
      percent += taughtPercent(world, content, person, id, fellows);
    }
    const gained = Math.floor((xp * Math.max(percent, 0)) / 100);
    grow(content, progress, ceiling, gained);
    learned += gained;
    if (isSkill(id) && progress.value > before) {
      noteRank(world, content, person.id, id, before, progress.value);
      world.bestSkill = Math.max(world.bestSkill, progress.value);
    }
  }
  grow(content, person.level, ceiling, learned);
}

function ensureProgress(person: Person, id: Trainable): Progress {
  const start = (): Progress => ({ value: 1, xp: 0 });
  return isSkill(id) ? (person.skills[id] ??= start()) : (person.stats[id] ??= start());
}

/** Extra experience thanks to a teacher, in percent. 0 if nobody around knows more. */
function taughtPercent(
  world: WorldState,
  content: SimContent,
  student: Person,
  skillId: SkillId,
  fellows: readonly Person[],
): number {
  const valueFor = (person: Person): number => person.skills[skillId]?.value ?? 1;
  const ownRank = rankIndex(content, valueFor(student));
  let teacher: Person | undefined;
  for (const fellow of fellows) {
    if (
      fellow.alive &&
      fellow !== student &&
      rankIndex(content, valueFor(fellow)) > ownRank &&
      (!teacher || valueFor(fellow) > valueFor(teacher))
    ) {
      teacher = fellow;
    }
  }
  if (!teacher) {
    return 0;
  }
  const percent = statOf(content, teacher, 'stat.teaching', { tick: world.tick, towards: student });
  if (percent > 0) {
    train(world, content, teacher, content.progression.teacherTraining);
  }
  return Math.max(percent, 0);
}

/** Counts something someone did, and gives them what they have earned with it. */
export function countDeed(world: WorldState, content: SimContent, person: Person, deed: DeedId): void {
  const count = (person.deeds[deed] ?? 0) + 1;
  person.deeds[deed] = count;
  const isDone = (goal: DeedCount): boolean => goal.deed === deed && count >= goal.count;
  for (const { id, unlock } of content.perks) {
    if (isDone(unlock) && !person.perkIds.includes(id)) {
      person.perkIds.push(id);
      chronicle(world, 'perk_earned', { personId: person.id, contentId: id });
    }
  }
  const reveal = person.giftId === null ? null : content.giftById.get(person.giftId)?.reveal;
  if (reveal && isDone(reveal)) {
    revealGift(world, person);
  }
}

function revealGift(world: WorldState, person: Person): void {
  if (!person.giftRevealed) {
    person.giftRevealed = true;
    chronicle(world, 'gift_revealed', { personId: person.id, contentId: person.giftId });
  }
}

/** Whether something keeps them from dying now. If so, it will not do so again for a while. */
export function cheatsDeath(world: WorldState, content: SimContent, person: Person): boolean {
  const hasRescue = (effects: readonly PersonEffect[]): PersonEffect | undefined =>
    effects.find(({ id }) => id === 'on_fatal');
  const rescue = hasRescue(effectsOf(content, person));
  if (rescue?.id !== 'on_fatal' || world.tick < person.fatalReadyTick) {
    return false;
  }
  person.fatalReadyTick = world.tick + rescue.cooldownTicks;
  if (person.giftId !== null && hasRescue(content.giftById.get(person.giftId)?.effects ?? [])) {
    revealGift(world, person);
  }
  return true;
}

/** Their best skill. Of equally good ones, the first by ID. Null if they have none. */
export function bestSkillOf({ skills }: Pick<Person, 'skills'>): { id: SkillId; value: number } | null {
  let best: { id: SkillId; value: number } | null = null;
  for (const id of (Object.keys(skills) as SkillId[]).sort()) {
    const value = skills[id]?.value ?? 1;
    if (!best || value > best.value) {
      best = { id, value };
    }
  }
  return best;
}
