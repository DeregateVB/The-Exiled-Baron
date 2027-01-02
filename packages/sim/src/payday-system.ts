import { type Appointment, appointmentOf, LOYALTY_MAX } from './appointments.ts';
import { changeFeeling, clamp, feelingFor, remember } from './minds.ts';
import { changeLoyalty, helpersOf, personOf } from './office.ts';
import { statOf } from './progression.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** What someone feels about a patron who does not pay them. */
const UNPAID_FEELING = -4;
/** Serving under the same patron for a day brings people closer. */
const COLLEAGUE_FEELING = 1;

/** Loyalty moves towards a level that these parts add up to, by at most so much per day. */
const LOYALTY_STEP = 5;
const BASE_LOYALTY = 50;
const MAX_TENURE_DAYS = 10;
const PAID_LOYALTY = 15;
const UNPAID_LOYALTY = -25;
/** Responsibility for others without any budget for it. */
const HARSH_MANDATE_LOYALTY = -20;
/** By risk tolerance: being watched closely, or trusted. */
const RISK_LOYALTY = [-5, 0, 5] as const;
const PATRON_FEELING_DIVISOR = 2;
const COLLEAGUE_FEELING_DIVISOR = 4;

/** At the start of each day: new budgets, wages, and a step of loyalty. */
export function runPayday(world: WorldState, content: SimContent): void {
  const { tick, appointments } = world;
  if (tick === 0 || tick % content.ticksPerDay !== 0) {
    return;
  }
  for (const appointment of appointments) {
    appointment.budgetSpent = 0;
  }
  const paid = new Set(
    appointments.filter((appointment) => payWage(world, content, appointment)).map((a) => a.personId),
  );
  for (const appointment of appointments) {
    befriendColleagues(world, content, appointment);
  }
  for (const appointment of appointments) {
    const target = loyaltyTarget(world, content, appointment, paid.has(appointment.personId));
    changeLoyalty(appointment, clamp(target - appointment.loyalty, -LOYALTY_STEP, LOYALTY_STEP));
  }
}

/** Pays a helper out of the patron's budget. The player's own appointees draw no wage. */
function payWage(world: WorldState, content: SimContent, appointment: Appointment): boolean {
  const { personId, appointedById, jobId } = appointment;
  const patron = appointedById === null ? null : appointmentOf(world.appointments, appointedById);
  if (!patron) {
    return false;
  }
  const person = personOf(world, personId);
  const wage = content.jobById.get(jobId)?.dailyWage ?? 0;
  if (wage > patron.budgetCap - patron.budgetSpent || wage > world.treasury) {
    remember(person, { tick: world.tick, code: 'unpaid', personId: patron.personId });
    changeFeeling(person, patron.personId, UNPAID_FEELING);
    return false;
  }
  world.treasury -= wage;
  patron.budgetSpent += wage;
  person.purse += wage;
  return true;
}

function colleaguesOf(world: WorldState, { personId, appointedById }: Appointment): Appointment[] {
  return helpersOf(world.appointments, appointedById).filter((other) => other.personId !== personId);
}

function befriendColleagues(world: WorldState, content: SimContent, appointment: Appointment): void {
  const servesForADay = ({ appointedAtTick }: Appointment): boolean =>
    world.tick - appointedAtTick >= content.ticksPerDay;
  if (!servesForADay(appointment)) {
    return;
  }
  const person = personOf(world, appointment.personId);
  for (const colleague of colleaguesOf(world, appointment).filter(servesForADay)) {
    changeFeeling(person, colleague.personId, COLLEAGUE_FEELING);
  }
}

function loyaltyTarget(
  world: WorldState,
  content: SimContent,
  appointment: Appointment,
  isPaid: boolean,
): number {
  const { personId, appointedById, appointedAtTick, mandateScope, budgetCap, riskTolerance } =
    appointment;
  const person = personOf(world, personId);
  const days = Math.floor((world.tick - appointedAtTick) / content.ticksPerDay);
  let target = BASE_LOYALTY + Math.min(days, MAX_TENURE_DAYS) + RISK_LOYALTY[riskTolerance];
  target += statOf(content, person, 'stat.loyalty', { tick: world.tick });
  if (mandateScope !== 'self' && budgetCap === 0) {
    target += HARSH_MANDATE_LOYALTY;
  }
  // They have no feelings about the player yet, and the player pays no wages.
  if (appointedById !== null) {
    target += isPaid ? PAID_LOYALTY : UNPAID_LOYALTY;
    target += Math.trunc(feelingFor(person, appointedById) / PATRON_FEELING_DIVISOR);
  }
  const colleagues = colleaguesOf(world, appointment);
  if (colleagues.length > 0) {
    const sum = colleagues.reduce((total, other) => total + feelingFor(person, other.personId), 0);
    target += Math.trunc(sum / (colleagues.length * COLLEAGUE_FEELING_DIVISOR));
  }
  return clamp(target, 0, LOYALTY_MAX);
}
