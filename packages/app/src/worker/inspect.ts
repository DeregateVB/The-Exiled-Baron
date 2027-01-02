import { type Appointment, appointmentOf, type Progress, type Simulation } from '@exiled-baron/sim';
import type { PersonDetail } from '../protocol.ts';

/** A copy of everything the inspector shows about one person. Null if there is no such person. */
export function inspectPerson(
  simulation: Simulation,
  personId: number,
): PersonDetail | null {
  const { world } = simulation;
  const person = world.people.find(({ id }) => id === personId);
  if (!person) {
    return null;
  }
  const { appointments } = world;
  const appointment = appointmentOf(appointments, personId);
  const patrons: Appointment[] = [];
  // Ends, because every patron has a lower depth than those they appointed.
  for (let next = appointment?.appointedById ?? null; next !== null; ) {
    const patron = appointmentOf(appointments, next);
    if (patron) {
      patrons.push(patron);
    }
    next = patron?.appointedById ?? null;
  }
  const { id, companionId, needs, traits, routineId, reasons, memories, relationships } = person;
  const { purse, injuredTicks, lastRefusal, joinedTick, level, giftId, giftRevealed, perkIds } = person;
  return structuredClone({
    id,
    companionId,
    needs,
    traits,
    routineId,
    reasons,
    memories,
    relationships,
    joinedTick,
    level: { ...level, xpCost: simulation.xpCost(level.value) },
    stats: valuesOf(person.stats),
    skills: valuesOf(person.skills),
    derivedStats: simulation.derivedStats(personId),
    giftId: giftRevealed ? giftId : null,
    perkIds,
    purse,
    injuredTicks,
    lastRefusal,
    crafting: person.alive ? simulation.craftOptions(personId) : [],
    appointment,
    patrons,
    appointeeIds: appointments
      .filter(({ appointedById }) => appointedById === personId)
      .map((appointee) => appointee.personId),
  });
}

function valuesOf<Id extends string>(growth: Readonly<Record<Id, Progress>>): Record<Id, number> {
  const entries = Object.entries<Progress>(growth).map(([id, { value }]) => [id, value]);
  return Object.fromEntries(entries) as Record<Id, number>;
}
