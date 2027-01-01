import type { CastMember } from './types.ts';

/** The ten people of every new world. Patrons come before the people they appoint. */
export const cast: readonly CastMember[] = [
  {
    id: 'cast.osric',
    name: 'Osric',
    traits: ['trait.hardworking'],
    routineId: 'routine.village_day',
    role: { jobId: 'job.steward', appointedBy: null, mandateScope: 'village' },
  },
  {
    id: 'cast.berta',
    name: 'Berta',
    traits: ['trait.gruff', 'trait.hardworking'],
    routineId: 'routine.village_day',
    role: { jobId: 'job.foreman', appointedBy: 'cast.osric', mandateScope: 'crew' },
  },
  {
    id: 'cast.wat',
    name: 'Wat',
    traits: ['trait.hearty_eater'],
    routineId: 'routine.village_day',
    role: { jobId: 'job.farmhand', appointedBy: 'cast.berta', mandateScope: 'self' },
  },
  {
    id: 'cast.ida',
    name: 'Ida',
    traits: ['trait.sociable'],
    routineId: 'routine.village_day',
    role: { jobId: 'job.farmhand', appointedBy: 'cast.berta', mandateScope: 'self' },
  },
  {
    id: 'cast.gerold',
    name: 'Gerold',
    traits: ['trait.gruff'],
    routineId: 'routine.village_day',
    role: { jobId: 'job.guard_captain', appointedBy: null, mandateScope: 'crew' },
  },
  {
    id: 'cast.runa',
    name: 'Runa',
    traits: [],
    routineId: 'routine.night_watch',
    role: { jobId: 'job.guard', appointedBy: 'cast.gerold', mandateScope: 'self' },
  },
  {
    id: 'cast.tilda',
    name: 'Tilda',
    traits: ['trait.sociable'],
    routineId: 'routine.village_day',
    role: null,
  },
  {
    id: 'cast.hob',
    name: 'Hob',
    traits: ['trait.lazy'],
    routineId: 'routine.village_day',
    role: null,
  },
  {
    id: 'cast.marek',
    name: 'Marek',
    traits: ['trait.hearty_eater', 'trait.lazy'],
    routineId: 'routine.village_day',
    role: null,
  },
  {
    id: 'cast.elsbeth',
    name: 'Elsbeth',
    traits: ['trait.hardworking', 'trait.sociable'],
    routineId: 'routine.village_day',
    role: null,
  },
];
