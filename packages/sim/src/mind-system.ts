import type { ActivityDef, ActivityId, ActivityScores, RecipeDef } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import { weighBounty } from './bounty-reasons.ts';
import { drillsFor, lessonsOf, type PlacedEffect, placeEffects } from './building-effects.ts';
import { weighBuilding } from './construction.ts';
import { craftBlock, craftTicks, type EconomyReport, finishRecipe, weighRecipe } from './crafting.ts';
import { type Bounty, expeditionFor, isAway, type Report, stopWaiting, volunteer } from './guild.ts';
import { feelingFor, NEED_MAX, type Person, type Reason, remember, strongestReasons } from './minds.ts';
import { finishHiring, finishSkimming, jobToGive, skimmableCoins } from './office.ts';
import { countDeed, train } from './progression.ts';
import { nextInt } from './rng.ts';
import { routineScores, type SimContent } from './sim-content.ts';
import { finishTalk } from './talk.ts';
import type { WorldState } from './world.ts';

/** What a need at NEED_MAX is worth. Half the level is worth a quarter of this. */
const DESPERATE_NEED_POINTS = 1000;
const POINTS_PER_FEELING = 2;
/** Someone they talked to within the last day is less interesting, so that people mix. */
const RECENT_TALK_POINTS = -150;
const RECENT_QUARREL_POINTS = -300;
/** For hiring and skimming, by the risk tolerance of the mandate. */
const RISK_POINTS = [-100, 0, 100] as const;
/** At this loyalty, it speaks neither for nor against skimming. */
const NEUTRAL_LOYALTY = 50;
const POINTS_PER_MISSING_LOYALTY = 6;
/** Someone caught skimming within the last day keeps their hands off. */
const RECENT_CAUGHT_POINTS = -400;

/** Something a person could do now. */
interface Option {
  readonly activity: ActivityDef;
  readonly companion: Person | null;
  readonly bounty: Bounty | null;
  readonly recipe: RecipeDef | null;
  readonly reasons: readonly Reason[];
  readonly score: number;
}

/**
 * Lets everyone carry on with their activity. Whoever finishes picks the one with
 * the highest score. Randomness only breaks exact ties and sets how long it takes.
 */
export function runMindSystem(
  world: WorldState,
  content: SimContent,
  report: Report,
  reportEconomy: (entry: EconomyReport) => void,
): void {
  const placed = placeEffects(world, content);
  for (const person of world.people) {
    // Someone may also leave during this loop, when the last volunteer completes their party.
    if (!person.alive || isAway(world, person.id)) {
      continue;
    }
    if (person.ticksRemaining > 0) {
      person.ticksRemaining -= 1;
    }
    if (person.ticksRemaining === 0) {
      finishActivity(world, content, person, placed, reportEconomy);
      startActivity(world, content, person, placed, report);
    }
  }
}

function finishActivity(
  world: WorldState,
  content: SimContent,
  person: Person,
  placed: readonly PlacedEffect[],
  reportEconomy: (entry: EconomyReport) => void,
): void {
  const companion = world.people.find(({ id, alive }) => id === person.companionId && alive);
  const effect =
    person.activityId === null ? null : content.activityById.get(person.activityId)?.effect;
  const fellows = world.people.filter(
    (other) => other !== person && other.activityId === person.activityId,
  );
  switch (effect?.id) {
    case 'mint_coins':
      world.treasury += effect.coins;
      world.moneyIssued += effect.coins;
      finishShift(world, content, person, fellows, placed);
      break;
    case 'appoint_helper':
      if (companion) {
        finishHiring(world, content, person, companion);
      }
      break;
    case 'skim_coins':
      finishSkimming(world, content, person, effect.coins);
      break;
    case 'join_party':
      stopWaiting(world, person.id);
      remember(person, { tick: world.tick, code: 'party_not_formed', personId: null });
      break;
    case 'run_recipe':
      finishRecipe(world, content, person, fellows, reportEconomy);
      break;
    default:
      if (companion) {
        finishTalk(world, content, person, companion);
      }
  }
  if (person.activityId !== null) {
    train(world, content, person, content.activityById.get(person.activityId)?.training ?? {}, fellows);
  }
  person.companionId = null;
}

/** Ordinary work teaches what the job is about. */
function finishShift(
  world: WorldState,
  content: SimContent,
  person: Person,
  fellows: readonly Person[],
  placed: readonly PlacedEffect[],
): void {
  const jobId = appointmentOf(world.appointments, person.id)?.jobId;
  const job = jobId === undefined ? undefined : content.jobById.get(jobId);
  train(world, content, person, job?.training ?? {}, fellows);
  for (const drill of drillsFor(world, placed, person)) {
    train(world, content, person, lessonsOf(drill, person), fellows);
  }
  countDeed(world, content, person, 'deed.shifts');
}

function startActivity(
  world: WorldState,
  content: SimContent,
  person: Person,
  placed: readonly PlacedEffect[],
  report: Report,
): void {
  const options = listOptions(world, content, person, placed);
  const chosen = choose(world, options);
  const { activity, companion, bounty, recipe, reasons } = chosen;
  person.activityId = activity.id;
  person.recipeId = recipe?.id ?? null;
  person.ticksRemaining = recipe
    ? craftTicks(world, content, person, recipe)
    : nextInt(world.rng.activity, activity.minTicks, activity.maxTicks);
  person.companionId = companion?.id ?? null;
  person.reasons = strongestReasons(reasons);
  rememberRefusal(world, person, options, chosen);
  if (bounty) {
    volunteer(world, content, person, bounty, report);
  }
}

/** Keeps why they did not take the bounty that appealed to them most. */
function rememberRefusal(
  { tick }: WorldState,
  person: Person,
  options: readonly Option[],
  chosen: Option,
): void {
  if (chosen.bounty) {
    person.lastRefusal = null;
    return;
  }
  const [first, ...others] = options.filter(({ bounty }) => bounty);
  if (!first) {
    return;
  }
  const { bounty, score, reasons } = others.reduce(
    (best, option) => (option.score > best.score ? option : best),
    first,
  );
  if (bounty) {
    person.lastRefusal = {
      tick,
      bountyId: bounty.id,
      points: score,
      chosenPoints: chosen.score,
      reasons: strongestReasons(reasons),
    };
  }
}

function choose(world: WorldState, options: readonly Option[]): Option {
  const best = Math.max(...options.map(({ score }) => score));
  const tied = options.filter(({ score }) => score === best);
  const chosen = tied[tied.length > 1 ? nextInt(world.rng.mind, 0, tied.length - 1) : 0];
  if (!chosen) {
    throw new Error('Content has no activity that is possible alone');
  }
  return chosen;
}

/** In a fixed order: by activity ID, then by the ID of the other person, the bounty or the recipe. */
function listOptions(
  world: WorldState,
  content: SimContent,
  person: Person,
  placed: readonly PlacedEffect[],
): Option[] {
  const option = (
    activity: ActivityDef,
    companion: Person | null,
    bounty: Bounty | null = null,
    recipe: RecipeDef | null = null,
    extra: readonly Reason[] = [],
  ): Option => {
    const reasons = weigh(world, content, person, activity, companion, placed);
    reasons.push(...extra);
    if (bounty) {
      reasons.push(...weighBounty(world, content, person, bounty, placed));
    }
    if (recipe) {
      reasons.push(...weighRecipe(world, content, recipe));
    }
    return {
      activity,
      companion,
      bounty,
      recipe,
      reasons,
      score: reasons.reduce((sum, { points }) => sum + points, 0),
    };
  };
  const allowsCompany = (id: ActivityId | null): boolean =>
    id !== null && content.activityById.get(id)?.allowsCompany === true;
  const available = world.people.filter(
    (other) => other !== person && allowsCompany(other.activityId),
  );
  const appointment = appointmentOf(world.appointments, person.id);
  const unassigned =
    appointment && jobToGive(world, content, appointment)
      ? available.filter(({ id }) => !appointmentOf(world.appointments, id))
      : [];
  return content.activities.flatMap((activity) => {
    const { effect } = activity;
    switch (effect?.id) {
      case 'appoint_helper':
        return unassigned.map((companion) => option(activity, companion));
      case 'skim_coins':
        return appointment && skimmableCoins(world, appointment, effect.coins) > 0
          ? [option(activity, null)]
          : [];
      case 'join_party':
        return world.bounties
          .filter(({ id }) => !expeditionFor(world, id))
          .map((bounty) => option(activity, null, bounty));
      case 'be_away':
        return [];
      case 'build_project': {
        const extra = weighBuilding(world, content, person);
        return extra ? [option(activity, null, null, null, extra)] : [];
      }
      case 'run_recipe':
        return content.recipes
          .filter(
            (recipe) =>
              recipe.kind === effect.kind && craftBlock(world, content, person, recipe) === null,
          )
          .map((recipe) => option(activity, null, null, recipe));
      default:
        return activity.needsCompany
          ? available.map((companion) => option(activity, companion))
          : [option(activity, null)];
    }
  });
}

/** Everything that speaks for or against an option. The points add up to its score. */
function weigh(
  world: WorldState,
  content: SimContent,
  person: Person,
  activity: ActivityDef,
  companion: Person | null,
  placed: readonly PlacedEffect[],
): Reason[] {
  const reasons: Reason[] = [];
  const add = (
    code: Reason['code'],
    points: number,
    contentId: Reason['contentId'] = null,
    personId: number | null = null,
  ): void => {
    reasons.push({ code, contentId, personId, points });
  };
  const addScore = (
    code: Reason['code'],
    source: { readonly id: NonNullable<Reason['contentId']> } | undefined,
    scores: ActivityScores | undefined,
  ): void => {
    add(code, scores?.[activity.id] ?? 0, source?.id);
  };

  add('base', activity.baseScore);
  add('work_priority', Math.floor((activity.workPriorityScore * world.workPriority) / 100));
  add('injured', person.injuredTicks > 0 ? activity.injuredScore : 0);
  for (const { id } of content.needs) {
    if (activity.relief[id] !== undefined) {
      add('need', needPoints(person.needs[id] ?? 0), id);
    }
  }
  for (const traitId of person.traits) {
    const trait = content.traitById.get(traitId);
    addScore('trait', trait, trait?.activityScores);
  }
  const appointment = appointmentOf(world.appointments, person.id);
  const job = appointment ? content.jobById.get(appointment.jobId) : undefined;
  addScore('duty', job, job?.activityScores);
  const routine = person.routineId === null ? undefined : content.routineById.get(person.routineId);
  addScore('routine', routine, routine && routineScores(routine, world.tick, content.ticksPerDay));
  for (const { sourceId, effect: from } of placed) {
    if (from.id === 'activity_scores') {
      add('place', from.scores[activity.id] ?? 0, sourceId);
    }
  }

  const { effect } = activity;
  if (appointment && (effect?.id === 'appoint_helper' || effect?.id === 'skim_coins')) {
    add('mandate', RISK_POINTS[appointment.riskTolerance]);
  }
  if (appointment && effect?.id === 'skim_coins') {
    const { loyalty, appointedById } = appointment;
    add('loyalty', (NEUTRAL_LOYALTY - loyalty) * POINTS_PER_MISSING_LOYALTY, null, appointedById);
    const caught = person.memories.findLast(({ code }) => code === 'caught_skimming');
    if (caught && world.tick - caught.tick < content.ticksPerDay) {
      add('recent_caught', RECENT_CAUGHT_POINTS);
    }
  }

  if (companion) {
    add('company', feelingFor(person, companion.id) * POINTS_PER_FEELING, null, companion.id);
    const last = person.memories.findLast(
      ({ code, personId }) =>
        (code === 'good_talk' || code === 'quarrel') && personId === companion.id,
    );
    // Having just talked is no reason against hiring someone.
    if (last && effect?.id !== 'appoint_helper' && world.tick - last.tick < content.ticksPerDay) {
      if (last.code === 'quarrel') {
        add('recent_quarrel', RECENT_QUARREL_POINTS, null, companion.id);
      } else {
        add('recent_talk', RECENT_TALK_POINTS, null, companion.id);
      }
    }
  }
  return reasons;
}

function needPoints(level: number): number {
  return Math.floor((DESPERATE_NEED_POINTS * level * level) / (NEED_MAX * NEED_MAX));
}
