import type { JobId, MandateScope, RiskTolerance } from '@exiled-baron/content';

export const MANDATE_SCOPES: readonly MandateScope[] = ['village', 'crew', 'self'];
export const RISK_TOLERANCES: readonly RiskTolerance[] = [0, 1, 2];
/** Loyalty runs from 0 to this. */
export const LOYALTY_MAX = 100;
/** Nobody is appointed further down than this. */
export const MAX_APPOINTMENT_DEPTH = 2;

/** What a patron allows. It adds points to the holder's own choices and never makes them. */
export interface Mandate {
  readonly mandateScope: MandateScope;
  /** Coins per day, for the wages of helpers. Whatever is left can be skimmed. */
  readonly budgetCap: number;
  readonly riskTolerance: RiskTolerance;
}

/** Someone's role, and where its authority comes from. Each person holds at most one. */
export interface Appointment {
  /** Who holds the role. */
  readonly personId: number;
  readonly jobId: JobId;
  /** The patron, who holds a role too. Null if the player made the appointment. */
  appointedById: number | null;
  /** 0 if the player made the appointment, otherwise one more than the patron's. */
  appointmentDepth: number;
  mandateScope: MandateScope;
  budgetCap: number;
  /** Since the day began. May exceed the cap if that was lowered during the day. */
  budgetSpent: number;
  riskTolerance: RiskTolerance;
  /** To the patron, from 0 to LOYALTY_MAX. */
  loyalty: number;
  readonly appointedAtTick: number;
}

/** What is needed to read the chain of office. */
type Lineage = readonly Readonly<Appointment>[];

export function appointmentOf<T extends Lineage>(appointments: T, personId: number): T[number] | null {
  return appointments.find((appointment) => appointment.personId === personId) ?? null;
}

/** Depth of a role given by this patron. Throws if the patron holds none. */
export function depthUnder(appointments: Lineage, patronId: number | null): number {
  if (patronId === null) {
    return 0;
  }
  const patron = appointmentOf(appointments, patronId);
  if (!patron) {
    throw new RangeError(`Person ${patronId} holds no role, so they cannot appoint anyone`);
  }
  return patron.appointmentDepth + 1;
}

/** Adds a role in its place in the order. The holder must have none yet. */
export function insertAppointment(appointments: Appointment[], appointment: Appointment): void {
  const index = appointments.findIndex(({ personId }) => personId > appointment.personId);
  appointments.splice(index === -1 ? appointments.length : index, 0, appointment);
}

/**
 * Takes a role away. Whoever its holder appointed keeps their role and moves up
 * to the holder's own patron, so the chain of office has no gaps.
 */
export function removeAppointment(appointments: Appointment[], personId: number): void {
  const index = appointments.findIndex((appointment) => appointment.personId === personId);
  const [removed] = index === -1 ? [] : appointments.splice(index, 1);
  if (!removed) {
    return;
  }
  for (const appointment of appointments) {
    if (appointment.appointedById === personId) {
      appointment.appointedById = removed.appointedById;
      updateDepth(appointments, appointment);
    }
  }
}

function updateDepth(appointments: Appointment[], appointment: Appointment): void {
  appointment.appointmentDepth = depthUnder(appointments, appointment.appointedById);
  for (const below of appointments) {
    if (below.appointedById === appointment.personId) {
      updateDepth(appointments, below);
    }
  }
}

/**
 * Lists every broken rule of the chain of office. Depths that grow by one from
 * each patron also rule out loops.
 */
export function findLineageProblems(appointments: Lineage, personIds: ReadonlySet<number>): string[] {
  const problems: string[] = [];
  let previousId = 0;
  for (const { personId, appointedById, appointmentDepth } of appointments) {
    if (personId <= previousId) {
      problems.push(`the role of person ${personId} is out of order or duplicated`);
    }
    previousId = personId;
    if (!personIds.has(personId)) {
      problems.push(`a role is held by unknown person ${personId}`);
    }
    const patron = appointedById === null ? null : appointmentOf(appointments, appointedById);
    if (appointedById !== null && !patron) {
      problems.push(`person ${personId} was appointed by person ${appointedById}, who holds no role`);
      continue;
    }
    const expected = patron ? patron.appointmentDepth + 1 : 0;
    if (appointmentDepth !== expected) {
      problems.push(`person ${personId} has appointment depth ${appointmentDepth}, not ${expected}`);
    }
  }
  return problems;
}
