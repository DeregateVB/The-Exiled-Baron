import type { ActivityId } from '@exiled-baron/content';
import {
  appointmentOf,
  type Command,
  CommandError,
  type Milestone,
  type Simulation,
  type SkippedBackup,
  TICKS_PER_SECOND,
  type WorldState,
} from '@exiled-baron/sim';
import type { BountySnapshot, Request, Response, SimEvent, Snapshot, VillageSnapshot, WorldOrigin } from '../protocol.ts';
import { inspectPerson } from './inspect.ts';

/** What the running world itself answers. */
export type WorldRequest = Extract<
  Request,
  { type: 'pause' | 'play' | 'command' | 'inspect' | 'requestWorldHash' | 'exportSave' }
>;

export interface SimHostOptions {
  /** Milliseconds from a clock that never runs backwards, such as performance.now(). */
  readonly now: () => number;
  readonly send: (response: Response) => void;
}

/**
 * Runs one world at a time inside the worker. It turns clock readings into elapsed
 * time and answers requests; `wake()` only has to be called often enough.
 */
export class SimHost {
  readonly #now: () => number;
  readonly #send: (response: Response) => void;
  #simulation: Simulation | null = null;
  #lastMs = 0;
  #announcedCommands = 0;
  #announcedReports = 0;
  #announcedEconomy = 0;
  #announcedDistrict = 0;
  /** The newest one the page knows. Undefined before it got anything. */
  #announcedMilestone: Milestone | null | undefined = undefined;
  #inspectedId: number | null = null;

  constructor({ now, send }: SimHostOptions) {
    this.#now = now;
    this.#send = send;
  }

  /** Starts running a world, in place of the current one if there is one. */
  run(simulation: Simulation, origin: WorldOrigin, skipped: readonly SkippedBackup[] = []): void {
    this.#simulation = simulation;
    this.#lastMs = Math.floor(this.#now());
    this.#announcedCommands = 0;
    this.#announcedReports = 0;
    this.#announcedEconomy = 0;
    this.#announcedDistrict = 0;
    this.#announcedMilestone = undefined;
    this.#inspectedId = null;
    const { seed } = simulation.world;
    this.#sendEvent({ type: 'ready', seed, ticksPerSecond: TICKS_PER_SECOND, origin, skipped });
    this.#sendSnapshot(simulation);
  }

  /** Runs nothing until the next `run()`. */
  stop(): void {
    this.#simulation = null;
  }

  receive(request: WorldRequest): void {
    const simulation = this.#simulation;
    if (!simulation) {
      throw new Error(`No world is running, so it cannot take "${request.type}"`);
    }
    switch (request.type) {
      case 'pause':
        // First run what was due until now, so pausing does not lose it.
        this.wake();
        simulation.pause();
        this.#sendSnapshot(simulation);
        break;
      case 'play':
        // First use up the time spent paused, so it is not caught up.
        this.wake();
        simulation.resume();
        this.#sendSnapshot(simulation);
        break;
      case 'command':
        this.#enqueue(simulation, request.command);
        break;
      case 'inspect':
        this.#inspectedId = request.personId;
        this.#sendSnapshot(simulation);
        break;
      case 'requestWorldHash':
        this.#send({ type: 'worldHash', tick: simulation.world.tick, hash: simulation.hash() });
        break;
      case 'exportSave':
        this.#send({
          type: 'saveExported',
          tick: simulation.world.tick,
          save: simulation.exportSave(),
        });
        break;
    }
  }

  /** Runs the ticks that are due. The simulation caps them, so a long gap is dropped. */
  wake(): void {
    const simulation = this.#simulation;
    if (!simulation) {
      return;
    }
    // Rounding the clock rather than each difference keeps fractions from adding up.
    const nowMs = Math.floor(this.#now());
    const elapsedMs = nowMs - this.#lastMs;
    this.#lastMs = nowMs;

    const before = new Map(simulation.world.people.map(({ id, activityId }) => [id, activityId]));
    if (simulation.advance(elapsedMs) === 0) {
      return;
    }
    this.#announceCommands(simulation);
    this.#announceActivities(simulation, before);
    this.#announceExpeditions(simulation);
    this.#announceEconomy(simulation);
    this.#announceDistrict(simulation);
    this.#sendSnapshot(simulation);
  }

  #enqueue(simulation: Simulation, command: Command): void {
    try {
      simulation.enqueue(command);
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      this.#sendEvent({ type: 'commandRejected', command, reason: error.code });
      return;
    }
    this.#sendSnapshot(simulation);
  }

  #announceCommands(simulation: Simulation): void {
    const taken = simulation.commandLog.slice(this.#announcedCommands);
    this.#announcedCommands += taken.length;
    for (const { tick, command, rejected } of taken) {
      this.#sendEvent(
        rejected
          ? { type: 'commandRejected', command, reason: rejected }
          : { type: 'commandApplied', tick, command },
      );
    }
  }

  #announceExpeditions(simulation: Simulation): void {
    const news = simulation.expeditionReports.slice(this.#announcedReports);
    this.#announcedReports += news.length;
    for (const report of news) {
      this.#sendEvent({ type: 'expedition', report });
    }
  }

  #announceEconomy(simulation: Simulation): void {
    const news = simulation.economyReports.slice(this.#announcedEconomy);
    this.#announcedEconomy += news.length;
    for (const report of news) {
      this.#sendEvent({ type: 'economy', report });
    }
  }

  #announceDistrict(simulation: Simulation): void {
    const news = simulation.districtReports.slice(this.#announcedDistrict);
    this.#announcedDistrict += news.length;
    for (const report of news) {
      this.#sendEvent({ type: 'district', report });
    }
  }

  /** Compares before and after the wake-up, so two changes within one wake-up count as one. */
  #announceActivities(simulation: Simulation, before: ReadonlyMap<number, ActivityId | null>): void {
    const { tick, people } = simulation.world;
    for (const { id: personId, activityId: to } of people) {
      const from = before.get(personId) ?? null;
      // A first activity is not a change.
      if (from !== null && to !== null && from !== to) {
        this.#sendEvent({ type: 'activityChanged', tick, personId, from, to });
      }
    }
  }

  /** Nobody is archived without a milestone, so the newest one tells whether anything is new. */
  #sendHistory({ world: { chronicle, archive } }: Simulation): void {
    const newest = chronicle.at(-1) ?? null;
    if (newest === this.#announcedMilestone) {
      return;
    }
    this.#announcedMilestone = newest;
    const history = structuredClone({ chronicle, archive });
    for (const person of history.archive) {
      Reflect.deleteProperty(person, 'giftId');
    }
    this.#send({ type: 'history', history });
  }

  #sendSnapshot(simulation: Simulation): void {
    this.#sendHistory(simulation);
    const { world } = simulation;
    const { tick, workPriority, people, appointments, treasury, stock, dungeonPressure } = world;
    const snapshot: Snapshot = {
      tick,
      paused: simulation.paused,
      workPriority,
      pendingCommandCount: simulation.pendingCommandCount,
      people: people.map(({ id, name, alive, injuredTicks, activityId, recipeId }) => ({
        id,
        name,
        alive,
        injured: injuredTicks > 0,
        activityId,
        recipeId,
        jobId: appointmentOf(appointments, id)?.jobId ?? null,
      })),
      treasury,
      stock: { ...stock },
      dungeonPressure: { ...dungeonPressure },
      bounties: listBounties(world),
      market: structuredClone({
        prices: world.marketPrice,
        history: world.priceHistory,
        nextCaravanTick: world.nextCaravanTick,
        lastVisit: world.lastCaravanVisit,
      }),
      village: describeVillage(simulation),
      inspected:
        this.#inspectedId === null
          ? null
          : inspectPerson(simulation, this.#inspectedId),
    };
    this.#send({ type: 'snapshot', snapshot });
  }

  #sendEvent(event: SimEvent): void {
    this.#send({ type: 'event', event });
  }
}

function describeVillage(simulation: Simulation): VillageSnapshot {
  const { tierId, plots, projects } = simulation.world;
  const heat = simulation.plotHeat();
  const upkeep = simulation.plotUpkeep();
  return {
    tierId,
    ...simulation.villageStats(),
    plots: plots.map((plot, index) => ({
      ...structuredClone(plot),
      upkeep: upkeep[index] ?? 0,
      works: simulation.worksOptions(plot),
      landValue: heat[index]?.landValue ?? 0,
      noise: heat[index]?.noise ?? 0,
      hazard: heat[index]?.hazard ?? 0,
    })),
    projects: projects.map(({ plotId, kind, buildingId, moduleId, replacesId, overseerId, workDone, workTicks }) => ({
      plotId,
      kind,
      buildingId,
      moduleId,
      replacesId,
      overseerId,
      workDone,
      workTicks,
    })),
  };
}

function listBounties({ bounties, expeditions }: Readonly<WorldState>): BountySnapshot[] {
  return bounties.map(({ id, dungeonId, reward, minPartySize, volunteerIds }) => {
    const expedition = expeditions.find(({ bountyId }) => bountyId === id);
    return {
      id,
      dungeonId,
      reward,
      minPartySize,
      partyIds: [...(expedition?.partyIds ?? volunteerIds)],
      expedition: expedition
        ? { phase: expedition.phase, ticksRemaining: expedition.ticksRemaining }
        : null,
    };
  });
}
