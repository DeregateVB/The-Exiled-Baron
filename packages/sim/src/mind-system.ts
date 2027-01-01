import type { ActivityDef, ActivityId, ActivityScores } from '@exiled-baron/content';
import { appointmentOf } from './appointments.ts';
import { feelingFor, NEED_MAX, type Person, type Reason, strongestReasons } from './minds.ts';
import { finishHiring, finishSkimming, jobToGive, skimmableCoins } from './office.ts';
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
  readonly reasons: readonly Reason[];
  readonly score: number;
}

/**
 * Lets everyone carry on with their activity. Whoever finishes picks the one with
 * the highest score. Randomness only breaks exact ties and sets how long it takes.
 */
export function runMindSystem(world: WorldState, content: SimContent): void {
  for (const person of world.people) {
    if (person.ticksRemaining > 0) {
      person.ticksRemaining -= 1;
    }
    if (person.ticksRemaining === 0) {
      finishActivity(world, content, person);
      startActivity(world, content, person);
    }
  }
}

function finishActivity(world: WorldState, content: SimContent, person: Person): void {
  const companion = world.people.find(({ id }) => id === person.companionId);
  const effect =
    person.activityId === null ? null : content.activityById.get(person.activityId)?.effect;
  switch (effect?.id) {
    case 'mint_coins':
      world.treasury += effect.coins;
      world.moneyIssued += effect.coins;
      break;
    case 'appoint_helper':
      if (companion) {
        finishHiring(world, content, person, companion);
      }
      break;
    case 'skim_coins':
      finishSkimming(world, person, effect.coins);
      break;
    default:
      if (companion) {
        finishTalk(world, content, person, companion);
      }
  }
  person.companionId = null;
}

function startActivity(world: WorldState, content: SimContent, person: Person): void {
  const { activity, companion, reasons } = choose(world, listOptions(world, content, person));
  person.activityId = activity.id;
  person.ticksRemaining = nextInt(world.rng.activity, activity.minTicks, activity.maxTicks);
  person.companionId = companion?.id ?? null;
  person.reasons = strongestReasons(reasons);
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

/** In a fixed order: by activity ID, then by the other person's ID. */
function listOptions(world: WorldState, content: SimContent, person: Person): Option[] {
  const option = (activity: ActivityDef, companion: Person | null): Option => {
    const reasons = weigh(world, content, person, activity, companion);
    return {
      activity,
      companion,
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
    switch (activity.effect?.id) {
      case 'appoint_helper':
        return unassigned.map((companion) => option(activity, companion));
      case 'skim_coins':
        return appointment && skimmableCoins(world, appointment, activity.effect.coins) > 0
          ? [option(activity, null)]
          : [];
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
