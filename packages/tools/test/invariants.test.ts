import { content } from '@exiled-baron/content';
import { type Person, Simulation, type WorldState } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import { checkRun, findViolations } from '../src/invariants.ts';

const options = {
  seed: 7,
  population: 3,
  content,
  treasury: 50,
  stock: { 'item.grain': 20 },
};

function worldAfterOneTick(): WorldState {
  const simulation = new Simulation(options);
  simulation.advance(100);
  return simulation.world;
}

const bounty: WorldState['bounties'][number] = {
  id: 1,
  dungeonId: 'dungeon.thornwald_cellar',
  reward: 10,
  minPartySize: 1,
  postedAtTick: 0,
  volunteerIds: [],
};

/** What a cottage on plot 7 would be, apart from its costs. */
const project: WorldState['projects'][number] = {
  plotId: 7,
  kind: 'build',
  buildingId: 'building.cottage',
  moduleId: null,
  replacesId: null,
  overseerId: null,
  coins: 0,
  goods: {},
  workDone: 0,
  workTicks: 600,
};
const plan = (world: WorldState, change: Partial<typeof project> = {}): void => {
  Object.assign(world.plots[6] ?? {}, { zoneId: 'zone.housing' });
  world.projects.push({ ...project, ...change });
};

const damagePerson =
  (change: Partial<Person>) =>
  ({ people: [first] }: WorldState): void => {
    Object.assign(first ?? {}, change);
  };

describe('state rules', () => {
  it('accept a healthy world', () => {
    expect(findViolations(worldAfterOneTick(), content)).toEqual([]);
  });

  it.each<[string, (world: WorldState) => void, string]>([
    ['negative stock', (w) => (w.stock['item.grain'] = -1), 'stock of item.grain is -1'],
    ['fractional stock', (w) => (w.stock['item.grain'] = 0.5), 'stock of item.grain is 0.5'],
    ['stock of an unknown item', (w) => (w.stock['item.gone'] = 1), 'unknown item item.gone'],
    ['coins from nowhere', (w) => (w.treasury += 1), '51 coins are held but 50 were issued'],
    ['vanished coins', (w) => (w.treasury -= 1), '49 coins are held but 50 were issued'],
    ['a negative treasury', (w) => (w.treasury = w.moneyIssued = -5), 'treasury is -5'],
    [
      'an unknown activity',
      ({ people: [first] }) => first && (first.activityId = 'activity.gone'),
      'person 1 refers to unknown activity activity.gone',
    ],
    [
      'a duplicate person ID',
      ({ people }) => people[0] && people.push({ ...people[0] }),
      'person ID 1 is out of order or duplicated',
    ],
    [
      'a skill beyond its limit',
      (w) => {
        w.bestSkill = 1000;
        damagePerson({ skills: { 'skill.blade': { value: 1000, xp: 0 } } })(w);
      },
      'skill.blade at 1000',
    ],
    ['experience that should have counted', damagePerson({ level: { value: 1, xp: 23 } }), 'level at 1 with 23 experience'],
    ['an unknown skill', damagePerson({ skills: { 'skill.gone': { value: 1, xp: 0 } } }), 'unknown skill.gone'],
    ['a skill better than the best', damagePerson({ skills: { 'skill.blade': { value: 900, xp: 0 } } }), 'person 1 is better than the best skill of'],
    ['an unknown gift', damagePerson({ giftId: 'gift.gone' }), 'has the gift gift.gone'],
    ['a perk earned twice', damagePerson({ perkIds: ['perk.rat_slayer', 'perk.rat_slayer'] }), 'perk.rat_slayer, perk.rat_slayer'],
    ['a death without a date', damagePerson({ diedTick: 1 }), 'person 1 came at 0 and died at 1'],
    ['an ID that nobody has', (w) => (w.nextPersonId = 3), '3 people are known, but 2 IDs were given out'],
    [
      'news about nobody',
      (w) => w.chronicle.push({ tick: 1, code: 'perk_earned', personId: 99, contentId: null, value: 0 }),
      'perk_earned names unknown person 99',
    ],
    ['a need beyond its limit', damagePerson({ needs: { 'need.food': 10_001 } }), 'has need.food at 10001'],
    ['an unknown trait', damagePerson({ traits: ['trait.gone'] }), 'refers to unknown trait.gone'],
    ['an unknown routine', damagePerson({ routineId: 'routine.gone' }), 'unknown routine.gone'],
    [
      'a reason from nowhere',
      damagePerson({ reasons: [{ code: 'need', contentId: 'need.gone', personId: null, points: 1 }] }),
      'refers to unknown need.gone',
    ],
    [
      'a feeling about nobody',
      damagePerson({ relationships: [{ personId: 99, feeling: 1 }] }),
      'refers to themselves or to unknown person 99',
    ],
    [
      'a feeling beyond its limit',
      damagePerson({ relationships: [{ personId: 2, feeling: 101 }] }),
      'feels 101 for person 2',
    ],
    [
      'a memory of the future',
      damagePerson({ memories: [{ tick: 2, code: 'quarrel', personId: 2 }] }),
      'memory of tick 2 out of order or in the future',
    ],
    ['company for work', damagePerson({ activityId: 'activity.work', companionId: 2 }), 'with companion 2'],
    ['a chat with nobody', damagePerson({ activityId: 'activity.chat', companionId: null }), 'companion null'],
    [
      'a loop in the chain of office',
      ({ appointments: [first] }) => first && Object.assign(first, { appointedById: 2, appointmentDepth: 2 }),
      'person 2 has appointment depth 1, not 3',
    ],
    ['a negative purse', (w) => {
      damagePerson({ purse: -1 })(w);
      w.moneyIssued -= 1;
    }, 'the purse of person 1 holds -1'],
    ['a purse filled from nowhere', damagePerson({ purse: 3 }), '53 coins are held but 50 were issued'],
    [
      'loyalty beyond its limit',
      ({ appointments: [first] }) => first && (first.loyalty = 101),
      'person 1 has loyalty 101',
    ],
    [
      'a fractional budget',
      ({ appointments: [first] }) => first && (first.budgetSpent = 0.5),
      'person 1 has spent 0.5 of 12 coins',
    ],
    [
      'escrow from nowhere',
      (w) => {
        w.bounties.push(bounty);
        w.nextBountyId = 2;
      },
      '60 coins are held but 50 were issued',
    ],
    [
      'a bounty for an unknown dungeon',
      (w) => {
        w.bounties.push({ ...bounty, dungeonId: 'dungeon.gone' });
        w.nextBountyId = 2;
        w.treasury -= 10;
      },
      'bounty 1 refers to unknown dungeon.gone',
    ],
    [
      'a bounty that was never issued',
      (w) => {
        w.bounties.push(bounty);
        w.treasury -= 10;
      },
      'bounty 1 is out of order, duplicated or not issued yet',
    ],
    [
      'pressure beyond its limit',
      (w) => (w.dungeonPressure['dungeon.thornwald_cellar'] = 101),
      'the pressure of dungeon.thornwald_cellar is 101',
    ],
    [
      'waiting for no party',
      damagePerson({ activityId: 'activity.muster', companionId: null }),
      'person 1 does activity.muster, which does not fit their party',
    ],
    [
      'an expedition of nobody',
      damagePerson({ activityId: 'activity.expedition', companionId: null }),
      'person 1 does activity.expedition, which does not fit their party',
    ],
    ['a price above its ceiling', (w) => (w.marketPrice['item.hide'] = 5), 'price of item.hide is 5'],
    ['a past price of nothing', (w) => w.priceHistory['item.hide']?.push(0), 'past price of item.hide is 0'],
    ['a price of an unknown item', (w) => (w.marketPrice['item.gone'] = 1), 'price refers to unknown item item.gone'],
    [
      'too long a history',
      (w) => (w.priceHistory['item.hide'] = Array<number>(25).fill(2)),
      '25 prices of item.hide are kept',
    ],
    ['caravan coins from nowhere', (w) => (w.caravanReserve = 9), '59 coins are held but 50 were issued'],
    [
      'a caravan in debt',
      (w) => {
        w.caravanReserve = -1;
        w.moneyIssued -= 1;
      },
      'the caravan holds -1 coins',
    ],
    ['a caravan that is late', (w) => (w.nextCaravanTick = 0), 'the caravan is overdue since tick 0'],
    [
      'a recipe without crafting',
      damagePerson({ recipeId: 'recipe.tan_leather' }),
      'with the recipe recipe.tan_leather',
    ],
    [
      'crafting nothing',
      damagePerson({ activityId: 'activity.craft', companionId: null }),
      'person 1 does activity.craft with the recipe null',
    ],
    ['coins for a building from nowhere', (w) => {
      plan(w, { coins: 30 });
    }, '80 coins are held but 50 were issued'],
    ['a building that is done but not there', (w) => {
      plan(w, { workDone: 600 });
    }, 'building.cottage on plot 7 is finished but still a project'],
    ['goods of an unknown kind in a project', (w) => {
      plan(w, { goods: { 'item.gone': 1 } });
    }, 'the project on plot 7 holds 1 of item.gone'],
    [
      'a building in the wrong zone',
      ({ plots }) => Object.assign(plots[7] ?? {}, { zoneId: 'zone.farm' }),
      'plot 8 has building.longhouse, which is unknown or belongs in another zone',
    ],
    [
      'an unknown zone',
      ({ plots }) => Object.assign(plots[0] ?? {}, { zoneId: 'zone.gone' }),
      'plot 1 refers to unknown zone.gone',
    ],
    [
      'a road that only leads one way',
      ({ plots }) => Object.assign(plots[0] ?? {}, { roadTo: [2] }),
      'plot 1 has a broken link to plot 2',
    ],
    [
      'a module that does not fit',
      ({ plots }) => Object.assign(plots[7] ?? {}, { moduleIds: ['module.well_winch'] }),
      'plot 8 has module.well_winch, which is unknown or does not fit there',
    ],
    [
      'more modules than slots',
      ({ plots }) => Object.assign(plots[7] ?? {}, { moduleIds: ['module.fire_bucket_rack', 'module.hearth_stone', 'module.patron_shrine'] }),
      'plot 8 has more modules than slots',
    ],
    [
      'a level that does not exist',
      ({ plots }) => Object.assign(plots[7] ?? {}, { level: 6 }),
      'plot 8 has a building of level 6',
    ],
    [
      'wear beyond its limit',
      ({ plots }) => Object.assign(plots[7] ?? {}, { wear: 101 }),
      'plot 8',
    ],
    [
      'an overseer whose job does not cover it',
      (w) => {
        Object.assign(w.plots[6] ?? {}, { zoneId: 'zone.market', buildingId: 'building.tavern' });
        w.projects.push({ ...project, kind: 'upgrade', buildingId: 'building.tavern', overseerId: 2 });
      },
      'person 2 is in charge on plot 7, which their job does not allow',
    ],
    [
      'a module on its way without a free slot',
      (w) => {
        Object.assign(w.plots[6] ?? {}, { zoneId: 'zone.market', buildingId: 'building.tavern', moduleIds: ['module.watch_lantern'] });
        Object.assign(w.appointments.find(({ personId }) => personId === 3) ?? {}, { jobId: 'job.guard_captain' });
        w.projects.push({ ...project, kind: 'module', buildingId: 'building.tavern', moduleId: 'module.brawl_pit', overseerId: 3 });
      },
      'plot 7 gets module.brawl_pit without a free slot',
    ],
    [
      'a module that leaves without being there',
      (w) => {
        Object.assign(w.plots[6] ?? {}, { zoneId: 'zone.market', buildingId: 'building.tavern' });
        Object.assign(w.appointments.find(({ personId }) => personId === 3) ?? {}, { jobId: 'job.guard_captain' });
        w.projects.push({ ...project, kind: 'remove', buildingId: 'building.tavern', moduleId: 'module.brawl_pit', overseerId: 3 });
      },
      'plot 7 loses module.brawl_pit, which is not there',
    ],
    [
      'a swap of something that is not there',
      (w) => {
        Object.assign(w.plots[6] ?? {}, { zoneId: 'zone.market', buildingId: 'building.tavern' });
        Object.assign(w.appointments.find(({ personId }) => personId === 3) ?? {}, { jobId: 'job.guard_captain' });
        w.projects.push({ ...project, kind: 'module', buildingId: 'building.tavern', moduleId: 'module.brawl_pit', replacesId: 'module.watch_lantern', overseerId: 3 });
      },
      'plot 7 loses module.watch_lantern, which is not there',
    ],
    ['an unknown tier', (w) => (w.tierId = 'tier.gone'), 'the settlement has the unknown tier.gone'],
    [
      'building without a project',
      damagePerson({ activityId: 'activity.construct', companionId: null }),
      '1 people are building 0 projects',
    ],
    ['a negative injury', damagePerson({ injuredTicks: -1 }), 'person 1 is injured for -1 ticks'],
    ['a missing patron', ({ appointments }) => appointments.shift(), 'who holds no role'],
    [
      'an unknown job',
      ({ appointments: [first] }) => first && Object.assign(first, { jobId: 'job.gone' }),
      'person 1 holds unknown job.gone',
    ],
  ])('catch %s', (_, damage, message) => {
    const world = worldAfterOneTick();
    damage(world);
    expect(findViolations(world, content)).toEqual([expect.stringContaining(message)]);
  });
});

describe('the dead', () => {
  it('may not hold a role, be busy or leave the village too empty', () => {
    const world = worldAfterOneTick();
    damagePerson({ alive: false, diedTick: 1 })(world);
    expect(findViolations(world, content)).toEqual([
      'person 1 is dead but holds a role',
      'person 1 is dead but still does or suffers something',
      'only 2 people are left',
    ]);
  });
});

describe('the archive', () => {
  it('counts for the rule that 5 people survive, although the list of people gets shorter', () => {
    const world = worldAfterOneTick();
    for (const id of [4, 5]) {
      world.archive.push({
        id, name: null, joinedTick: 0, diedTick: 0, cause: 'expedition', lastJobId: null,
        bestSkillId: null, bestSkillValue: 0, perkIds: [], giftId: null, estate: 0,
      });
    }
    world.nextPersonId = 6;
    // Of five people who ever lived here, all should still be alive.
    expect(findViolations(world, content)).toEqual(['only 3 people are left']);
    damagePerson({ memories: [{ tick: 0, code: 'quarrel', personId: 4 }] })(world);
    expect(findViolations(world, content)).toEqual(['only 3 people are left']);
    damagePerson({ relationships: [{ personId: 4, feeling: 1 }] })(world);
    expect(findViolations(world, content)).toContainEqual(expect.stringContaining('unknown person 4'));
  });
});

describe('a checked run', () => {
  it('sends expeditions, and nobody runs out of people', () => {
    const result = checkRun({ ...options, population: 10, treasury: 1000 }, 4000);
    expect(result.problems).toEqual([]);
    expect(Object.values(result.outcomes).reduce((sum, count) => sum + count, 0)).toBeGreaterThan(2);
    expect(result.outcomes.success).toBeGreaterThan(0);
    expect(result.living).toBeGreaterThanOrEqual(5);
    expect(result.economy.crafted).toBeGreaterThan(0);
    expect(result.economy.caravans).toBe(1);
    expect(result.village.built).toBeGreaterThan(0);
  });

  it('archives the dead in deadly times without breaking a rule or losing a coin', () => {
    // Far too dangerous, and everyone wants to go all the same.
    const dungeons = content.dungeons.map((dungeon) => ({ ...dungeon, dangerRating: 100 }));
    const activities = content.activities.map((activity) =>
      activity.effect?.id === 'join_party'
        ? { ...activity, baseScore: activity.baseScore + 600 }
        : activity,
    );
    const deadly = { seed: 1, population: 10, treasury: 5000, content: { ...content, dungeons, activities } };
    const result = checkRun(deadly, 12_000);
    expect(result.problems).toEqual([]);
    expect(result.outcomes.death).toBeGreaterThan(0);
    expect(result.history.archived).toBeGreaterThan(0);
    expect(result.living).toBeGreaterThanOrEqual(5);
  });

  it('passes for the real simulation and applies commands along the way', () => {
    const result = checkRun(options, 1000);
    expect(result.problems).toEqual([]);
    expect(result.ticks).toBe(1000);
    expect(result.commands).toBeGreaterThan(5);
  });

  it('stops at the first tick that breaks a state rule', () => {
    class Counterfeiter extends Simulation {
      override advance(elapsedMs: number): number {
        const ticks = super.advance(elapsedMs);
        if (this.world.tick === 40) {
          (this.world as WorldState).treasury += 1;
        }
        return ticks;
      }
    }
    const result = checkRun(options, 1000, (source) => new Counterfeiter(source));
    expect(result.ticks).toBe(40);
    expect(result.problems).toEqual(['tick 40: 51 coins are held but 50 were issued']);
  });

  it('reports a fraction, which cannot be hashed, instead of crashing', () => {
    class Shaver extends Simulation {
      override advance(elapsedMs: number): number {
        (this.world as WorldState).stock['item.grain'] = 19.5;
        return super.advance(elapsedMs);
      }
    }
    const result = checkRun(options, 1000, (source) => new Shaver(source));
    expect(result).toMatchObject({ problems: ['tick 1: stock of item.grain is 19.5'], hash: null });
  });

  it('notices a run that its seed and commands do not explain', () => {
    class HiddenInfluence extends Simulation {
      override advance(elapsedMs: number): number {
        const [first] = this.world.people;
        if (this.world.tick === 10 && first) {
          first.ticksRemaining += 1;
        }
        return super.advance(elapsedMs);
      }
    }
    const { problems } = checkRun(options, 1000, (source) => new HiddenInfluence(source));
    expect(problems).toContainEqual(expect.stringMatching(/^replay from the start: /));
  });

  it('notices state that a save does not carry', () => {
    class Forgetful extends Simulation {
      #ticksSinceStart = 0;

      override advance(elapsedMs: number): number {
        this.#ticksSinceStart += 1;
        // On the last tick, so that no later order covers it up.
        if (this.#ticksSinceStart === 1000) {
          this.enqueue({ type: 'setWorkPriority', value: 1 });
        }
        return super.advance(elapsedMs);
      }
    }
    const { problems } = checkRun(options, 1000, (source) => new Forgetful(source));
    expect(problems).toEqual([expect.stringMatching(/^save and reload at tick 500: /)]);
  });

  it('refuses a run too short to save halfway', () => {
    expect(() => checkRun(options, 1)).toThrow(RangeError);
  });
});
