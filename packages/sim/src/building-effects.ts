import type { BuildingId, ModuleId, PlaceEffect, StatId } from '@exiled-baron/content';
import { atLevel, type Plot, workingLevel } from './district.ts';
import { appointmentOf } from './appointments.ts';
import type { Person } from './minds.ts';
import type { SimContent } from './sim-content.ts';
import type { WorldState } from './world.ts';

/** An effect together with the building or module that has it. */
export interface PlacedEffect {
  readonly sourceId: BuildingId | ModuleId;
  readonly effect: PlaceEffect;
}

/**
 * Everything that buildings and modules in service do to the village, in the order of their IDs.
 * Nothing else in the engine reads it from content, and nothing knows their IDs. Of several of the
 * same kind only the one in the best state counts. While there are works on a building, neither it
 * nor its modules do anything.
 */
export function placeEffects(world: WorldState, content: SimContent): PlacedEffect[] {
  const sources = new Map<BuildingId | ModuleId, { level: number; effects: readonly PlaceEffect[] }>();
  const offer = (id: BuildingId | ModuleId, level: number, effects: readonly PlaceEffect[]): void => {
    if (level > (sources.get(id)?.level ?? 0)) {
      sources.set(id, { level, effects });
    }
  };
  for (const plot of world.plots) {
    const building = plot.buildingId === null ? undefined : content.buildingById.get(plot.buildingId);
    const level = workingLevel(plot);
    if (!building || level === 0 || hasWorks(world, plot)) {
      continue;
    }
    offer(building.id, level, atLevel(building.effects, level));
    for (const moduleId of plot.moduleIds) {
      offer(moduleId, level, content.moduleById.get(moduleId)?.play?.effects ?? []);
    }
  }
  return [...sources]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .flatMap(([sourceId, { effects }]) => effects.map((effect) => ({ sourceId, effect })));
}

function hasWorks({ projects }: WorldState, { id }: Plot): boolean {
  return projects.some(({ plotId }) => plotId === id);
}

/** All effects of one primitive, with their own fields. */
export function effectsWith<Id extends PlaceEffect['id']>(
  placed: readonly PlacedEffect[],
  id: Id,
): Extract<PlaceEffect, { id: Id }>[] {
  return placed
    .map(({ effect }) => effect)
    .filter((effect): effect is Extract<PlaceEffect, { id: Id }> => effect.id === id);
}

export function sumOf<T>(entries: readonly T[], valueOf: (entry: T) => number): number {
  return entries.reduce((sum, entry) => sum + valueOf(entry), 0);
}

type Drill = Extract<PlaceEffect, { id: 'drill' }>;

/** The drills that this person's job takes part in. */
export function drillsFor(
  world: WorldState,
  placed: readonly PlacedEffect[],
  person: Person,
): Drill[] {
  const jobId = appointmentOf(world.appointments, person.id)?.jobId;
  return effectsWith(placed, 'drill').filter(({ jobIds }) => jobId !== undefined && jobIds.includes(jobId));
}

/** What a drill still teaches them: only what they are not good at yet. */
export function lessonsOf({ training, belowValue }: Drill, person: Person): Drill['training'] {
  return Object.fromEntries(
    (Object.entries(training) as [StatId, number][]).filter(
      ([id]) => valueFor(person, id) < belowValue,
    ),
  );
}

/** Confidence without reason: they drill, but nobody in the village could tell them what they do wrong. */
export function unguidedNerve(
  world: WorldState,
  placed: readonly PlacedEffect[],
  person: Person,
): number {
  return sumOf(drillsFor(world, placed, person), (drill) => {
    const learns = Object.keys(lessonsOf(drill, person)).length > 0;
    const hasGuide = world.people.some(
      (other) =>
        other.alive &&
        Object.keys(drill.training).some((id) => valueFor(other, id as StatId) >= drill.belowValue),
    );
    return learns && !hasGuide ? drill.unguidedNerve : 0;
  });
}

function valueFor({ stats, skills }: Person, id: string): number {
  return (id.startsWith('skill.') ? skills[id as keyof typeof skills] : stats[id as StatId])?.value ?? 1;
}
