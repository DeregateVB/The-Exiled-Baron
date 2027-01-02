import type { JobDef, JobId, MandateScope } from '@exiled-baron/content';
import {
  type Appointment,
  appointmentOf,
  depthUnder,
  insertAppointment,
  LOYALTY_MAX,
  type Mandate,
  MAX_APPOINTMENT_DEPTH,
  removeAppointment,
} from './appointments.ts';
import { changeFeeling, clamp, feelingFor, FRIENDLY_FEELING, type MemoryCode, type Person, remember } from './minds.ts';
import { cancelProject } from './projects.ts';
import { nextInt } from './rng.ts';
import type { SimContent } from './sim-content.ts';
import { effectsWith, placeEffects, sumOf } from './building-effects.ts';
import { chronicle } from './chronicle.ts';
import type { DistrictReport } from './district.ts';
import type { WorldState } from './world.ts';

const STARTING_LOYALTY = 50;
/** What someone newly hired feels for it about their patron. */
const HIRED_FEELING = 10;
/** Chance that skimming is noticed, by risk tolerance: a bold mandate is looked at less closely. */
const CAUGHT_PERCENT = [45, 30, 15] as const;
const CAUGHT_LOYALTY = -10;
/** The patron takes being robbed worse than the robber takes being caught. */
const ROBBED_FEELING = -20;
const CAUGHT_FEELING = -5;
/** Losing a friend as a patron costs the next one loyalty. */
const PATRON_LOST_LOYALTY = -15;
/** The dismissed blame a patron of their own, who did not stand up for them. */
const DISMISSED_FEELING = -10;

/** Gives someone a job they will remember. A null patron stands for the player. */
export function appoint(
  world: WorldState,
  personId: number,
  jobId: JobId,
  patronId: number | null,
  { mandateScope, budgetCap, riskTolerance }: Mandate,
): void {
  insertAppointment(world.appointments, {
    personId,
    jobId,
    appointedById: patronId,
    appointmentDepth: depthUnder(world.appointments, patronId),
    mandateScope,
    budgetCap,
    budgetSpent: 0,
    riskTolerance,
    loyalty: STARTING_LOYALTY,
    appointedAtTick: world.tick,
  });
  const person = personOf(world, personId);
  remember(person, { tick: world.tick, code: 'appointed', personId: patronId });
}

/**
 * Takes someone's job away, also when they die. Whoever they appointed moves up to the next patron, and
 * everyone concerned remembers it. Works they were in charge of stop, and what was not spent on them
 * comes back. The chain of office is sound again afterwards.
 */
export function endAppointment(
  world: WorldState,
  personId: number,
  why: Extract<MemoryCode, 'dismissed' | 'role_ended' | 'died'>,
  report: (entry: DistrictReport) => void = () => undefined,
): void {
  const { appointments, tick } = world;
  const removed = appointmentOf(appointments, personId);
  if (!removed) {
    return;
  }
  const helpers = helpersOf(appointments, personId);
  removeAppointment(appointments, personId);
  for (const project of world.projects.filter(({ overseerId }) => overseerId === personId)) {
    const { plotId, buildingId } = project;
    cancelProject(world, project);
    chronicle(world, 'works_stopped', { personId, contentId: buildingId, value: plotId });
    report({ type: 'worksStopped', tick, plotId, buildingId, personId });
  }

  const person = personOf(world, personId);
  const patronId = removed.appointedById;
  if (why !== 'died') {
    // Only the player dismisses people so far.
    remember(person, { tick, code: why, personId: why === 'dismissed' ? null : patronId });
  }
  if (why === 'dismissed' && patronId !== null) {
    changeFeeling(person, patronId, DISMISSED_FEELING);
  }
  for (const helper of helpers) {
    const affected = personOf(world, helper.personId);
    remember(affected, { tick, code: why === 'died' ? 'patron_died' : 'patron_lost', personId });
    if (feelingFor(affected, personId) >= FRIENDLY_FEELING) {
      changeLoyalty(helper, PATRON_LOST_LOYALTY);
    }
  }
}

/** The job this person may give to someone now: within their scope, depth and daily budget. */
export function jobToGive(
  { appointments }: WorldState,
  content: SimContent,
  holder: Appointment,
): JobDef | null {
  const appoints = content.jobById.get(holder.jobId)?.appoints ?? null;
  const job = appoints === null ? undefined : content.jobById.get(appoints);
  if (!job || holder.mandateScope === 'self' || holder.appointmentDepth >= MAX_APPOINTMENT_DEPTH) {
    return null;
  }
  const wages = helpersOf(appointments, holder.personId).reduce(
    (sum, { jobId }) => sum + (content.jobById.get(jobId)?.dailyWage ?? 0),
    0,
  );
  return wages + job.dailyWage <= holder.budgetCap ? job : null;
}

/** Appoints the candidate, unless one of the two has lost or found a job in the meantime. */
export function finishHiring(
  world: WorldState,
  content: SimContent,
  person: Person,
  candidate: Person,
): void {
  const holder = appointmentOf(world.appointments, person.id);
  const job = holder && jobToGive(world, content, holder);
  if (!job || appointmentOf(world.appointments, candidate.id)) {
    return;
  }
  appoint(world, candidate.id, job.id, person.id, mandateUnder(holder));
  changeFeeling(candidate, person.id, HIRED_FEELING);
}

/** A helper's mandate reaches less far than the patron's, and with half the budget. */
function mandateUnder({ mandateScope, budgetCap, riskTolerance }: Appointment): Mandate {
  const narrower: MandateScope = mandateScope === 'village' ? 'crew' : 'self';
  return {
    mandateScope: narrower,
    budgetCap: narrower === 'self' ? 0 : Math.floor(budgetCap / 2),
    riskTolerance,
  };
}

/** Coins that someone could take now: no more than their budget has left and the treasury holds. */
export function skimmableCoins(
  { treasury }: WorldState,
  { budgetCap, budgetSpent }: Appointment,
  coins: number,
): number {
  return clamp(budgetCap - budgetSpent, 0, Math.min(coins, treasury));
}

/** Moves coins from the treasury to the person's purse, unless it is noticed. Then they stay. */
export function finishSkimming(
  world: WorldState,
  content: SimContent,
  person: Person,
  coins: number,
): void {
  const { tick } = world;
  const holder = appointmentOf(world.appointments, person.id);
  const taken = holder ? skimmableCoins(world, holder, coins) : 0;
  if (!holder || taken === 0) {
    return;
  }
  const patronId = holder.appointedById;
  const audits = effectsWith(placeEffects(world, content), 'strict_audit');
  const caughtPercent = CAUGHT_PERCENT[holder.riskTolerance] + sumOf(audits, ({ percent }) => percent);
  if (nextInt(world.rng.audit, 1, 100) > caughtPercent) {
    world.treasury -= taken;
    holder.budgetSpent += taken;
    person.purse += taken;
    remember(person, { tick, code: 'skimmed', personId: patronId });
    return;
  }
  changeLoyalty(holder, CAUGHT_LOYALTY + sumOf(audits, ({ loyalty }) => loyalty));
  remember(person, { tick, code: 'caught_skimming', personId: patronId });
  if (patronId !== null) {
    const patron = personOf(world, patronId);
    changeFeeling(person, patronId, CAUGHT_FEELING);
    changeFeeling(patron, person.id, ROBBED_FEELING);
    remember(patron, { tick, code: 'quarrel', personId: person.id });
  }
}

export function helpersOf(appointments: readonly Appointment[], patronId: number | null): Appointment[] {
  return appointments.filter(({ appointedById }) => appointedById === patronId);
}

export function changeLoyalty(appointment: Appointment, change: number): void {
  appointment.loyalty = clamp(appointment.loyalty + change, 0, LOYALTY_MAX);
}

export function personOf(world: WorldState, personId: number): Person {
  const person = world.people.find(({ id }) => id === personId);
  if (!person) {
    throw new Error(`There is no person ${personId}`);
  }
  return person;
}
