import { type Appointment, appointmentOf, type CraftOption, type WorldState } from '@exiled-baron/sim';
import type { PersonDetail } from '../protocol.ts';

/** A copy of everything the inspector shows about one person. Null if there is no such person. */
export function inspectPerson(
  world: Readonly<WorldState>,
  personId: number,
  craftOptions: (personId: number) => CraftOption[],
): PersonDetail | null {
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
  const { purse, injuredTicks, lastRefusal } = person;
  return structuredClone({
    id,
    companionId,
    needs,
    traits,
    routineId,
    reasons,
    memories,
    relationships,
    purse,
    injuredTicks,
    lastRefusal,
    crafting: person.alive ? craftOptions(personId) : [],
    appointment,
    patrons,
    appointeeIds: appointments
      .filter(({ appointedById }) => appointedById === personId)
      .map((appointee) => appointee.personId),
  });
}
