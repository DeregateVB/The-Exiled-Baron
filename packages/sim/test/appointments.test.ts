import { content } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { depthUnder, findLineageProblems, removeAppointment } from '../src/appointments.ts';
import { type Appointment, appointmentOf, Simulation } from '../src/index.ts';

const role = (personId: number, appointedById: number | null, appointmentDepth: number): Appointment => ({
  personId,
  jobId: 'job.helper',
  appointedById,
  appointmentDepth,
  mandateScope: 'self',
  budgetCap: 0,
  budgetSpent: 0,
  riskTolerance: 1,
  loyalty: 50,
  appointedAtTick: 0,
});
/** Person 1 appointed 2 and 5; person 2 appointed 3; person 3 appointed 4. */
const chain = (): Appointment[] => [role(1, null, 0), role(2, 1, 1), role(3, 2, 2), role(4, 3, 3), role(5, 1, 1)];
const everyone = new Set([1, 2, 3, 4, 5]);

describe('the starting chain of office', () => {
  const { world } = new Simulation({ seed: 1, population: 10, content });

  it('runs from the player over the steward and the foreman to the farmhands', () => {
    const lineage = world.appointments.map((a) => [a.personId, a.jobId, a.appointedById, a.appointmentDepth]);
    expect(lineage).toEqual([
      [1, 'job.steward', null, 0],
      [2, 'job.foreman', 1, 1],
      [3, 'job.farmhand', 2, 2],
      [4, 'job.farmhand', 2, 2],
      [5, 'job.guard_captain', null, 0],
      [6, 'job.guard', 5, 1],
    ]);
    expect(findLineageProblems(world.appointments, new Set(world.people.map(({ id }) => id)))).toEqual([]);
  });

  it('is remembered by those who were appointed', () => {
    expect(world.people[0]?.memories).toEqual([{ tick: 0, code: 'appointed', personId: null }]);
    expect(world.people[1]?.memories).toEqual([{ tick: 0, code: 'appointed', personId: 1 }]);
    expect(world.people[6]?.memories).toEqual([]);
  });

  it.each([1, 2, 3, 4, 5, 6, 12])('holds with a population of %i', (population) => {
    const { people, appointments } = new Simulation({ seed: 1, population, content }).world;
    expect(appointments).toHaveLength(Math.min(population, 6));
    expect(findLineageProblems(appointments, new Set(people.map(({ id }) => id)))).toEqual([]);
  });
});

describe('lineage rules', () => {
  it('accept a sound chain', () => {
    expect(findLineageProblems(chain(), everyone)).toEqual([]);
  });

  it.each<[string, Appointment[], string]>([
    ['a loop', [role(1, 2, 1), role(2, 1, 2)], 'person 1 has appointment depth 1, not 3'],
    ['someone who appointed themselves', [role(1, 1, 0)], 'person 1 has appointment depth 0, not 1'],
    ['a patron without a role', [role(1, 2, 1)], 'appointed by person 2, who holds no role'],
    ['a wrong depth', [role(1, null, 0), role(2, 1, 2)], 'person 2 has appointment depth 2, not 1'],
    ['an unknown holder', [role(9, null, 0)], 'a role is held by unknown person 9'],
    ['two roles for one person', [role(1, null, 0), role(1, null, 0)], 'out of order or duplicated'],
  ])('reject %s', (_, appointments, message) => {
    expect(findLineageProblems(appointments, everyone).join('\n')).toContain(message);
  });

  it('let only people with a role appoint others', () => {
    expect(depthUnder(chain(), null)).toBe(0);
    expect(depthUnder(chain(), 3)).toBe(3);
    expect(() => depthUnder(chain(), 9)).toThrow(RangeError);
  });
});

describe('removing a role', () => {
  it('moves those below to the next patron, with new depths all the way down', () => {
    const appointments = chain();
    removeAppointment(appointments, 2);
    expect(appointments).toEqual([role(1, null, 0), role(3, 1, 1), role(4, 3, 2), role(5, 1, 1)]);
  });

  it('at the top leaves those below appointed by the player', () => {
    const appointments = chain();
    removeAppointment(appointments, 1);
    expect(appointments).toEqual([role(2, null, 0), role(3, 2, 1), role(4, 3, 2), role(5, null, 0)]);
    expect(appointmentOf(appointments, 1)).toBeNull();
  });

  it('of someone who holds none changes nothing', () => {
    const appointments = chain();
    removeAppointment(appointments, 9);
    expect(appointments).toEqual(chain());
  });
});
