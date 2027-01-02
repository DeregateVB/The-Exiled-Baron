import { content as gameContent, type ContentPack, type PersonEffect } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { runArchive } from '../src/archive.ts';
import { chronicle } from '../src/chronicle.ts';
import {
  CommandError,
  MILESTONES_KEPT,
  MS_PER_TICK,
  type Person,
  Simulation,
  VALUE_MAX,
  type WorldState,
} from '../src/index.ts';
import { changeFeeling } from '../src/minds.ts';
import {
  ceilingOf,
  cheatsDeath,
  countDeed,
  powerOf,
  rollGrowth,
  statOf,
  strengthOf,
  train,
  xpCost,
} from '../src/progression.ts';
import { createRngStream } from '../src/rng.ts';
import { arrangeContent } from '../src/sim-content.ts';
import { fixtureContent, runTicks, plain, sameAtEveryLevel } from './fixture.ts';

const content = arrangeContent(gameContent);
const now = { tick: 0 };

/** The game's own village, where nobody has a gift, a trait or a low ceiling. */
function village(): { simulation: Simulation; world: WorldState; person: (id: number) => Person } {
  const simulation = new Simulation({ seed: 3, population: 10, content: gameContent });
  const world = simulation.world as WorldState;
  for (const person of world.people) {
    Object.assign(person, { traits: [], giftId: null, potential: VALUE_MAX });
  }
  const person = (id: number): Person => {
    const found = world.people.find((entry) => entry.id === id);
    if (!found) {
      throw new Error(`No person ${id}`);
    }
    return found;
  };
  return { simulation, world, person };
}

const setSkill = (person: Person, id: `skill.${string}`, value: number): void => {
  person.skills[id] = { value, xp: 0 };
};

describe('the curves', () => {
  it('double strength every 100 points, in whole numbers that never fall', () => {
    expect([0, 100, 200, 500, 900].map((value) => powerOf(content, value))).toEqual([100, 200, 400, 3200, 51_200]);
    let previous = 0;
    for (let value = 0; value <= VALUE_MAX; value++) {
      const power = powerOf(content, value);
      expect(Number.isSafeInteger(power) && power >= previous).toBe(true);
      previous = power;
    }
  });

  it('ask for more experience with every point', () => {
    const between = (from: number, to: number): number => {
      let sum = 0;
      for (let value = from; value < to; value++) {
        expect(xpCost(content, value + 1)).toBeGreaterThan(xpCost(content, value));
        sum += xpCost(content, value);
      }
      return sum;
    };
    expect(between(80, 150)).toBeGreaterThan(20 * between(1, 30));
  });
});

describe('what people are born with', () => {
  it('is the same for the same seed, in whole numbers within the limits', () => {
    const roll = (seed: number): object => rollGrowth(createRngStream(seed, 'progression'), content, { 'skill.blade': 25 });
    expect(roll(1)).toEqual(roll(1));
    expect(roll(1)).not.toEqual(roll(2));
    let gifted = 0;
    for (let seed = 0; seed < 300; seed++) {
      const growth = rollGrowth(createRngStream(seed, 'progression'), content, { 'skill.blade': 25 });
      expect(growth.skills['skill.blade']?.value).toBe(25);
      expect(growth.potential).toBeGreaterThanOrEqual(40);
      expect(growth.potential).toBeLessThan(750);
      gifted += growth.giftId === null ? 0 : 1;
    }
    expect(gifted).toBeGreaterThan(50);
    expect(gifted).toBeLessThan(130);
  });
});

describe('training', () => {
  it('turns experience into points and carries the rest over', () => {
    const { world, person } = village();
    setSkill(person(1), 'skill.blade', 10);
    const cost = xpCost(content, 10);
    train(world, content, person(1), { 'skill.blade': cost + 3 });
    expect(person(1).skills['skill.blade']).toEqual({ value: 11, xp: 3 });
    expect(person(1).level.value).toBeGreaterThan(1);
  });

  it('stops at the hidden ceiling, which a gift can raise', () => {
    const { world, person } = village();
    person(1).potential = 12;
    setSkill(person(1), 'skill.blade', 11);
    train(world, content, person(1), { 'skill.blade': 1_000_000 });
    expect(person(1).skills['skill.blade']).toEqual({ value: 12, xp: 0 });
    person(1).giftId = 'gift.prodigy_spark';
    expect(ceilingOf(content, person(1))).toBe(132);
    train(world, content, person(1), { 'skill.blade': 1_000_000 });
    expect(person(1).skills['skill.blade']?.value).toBe(132);
  });

  it('goes faster next to someone of a higher rank, who learns to teach', () => {
    const gainedNextTo = (teacher: number, prepare: (v: ReturnType<typeof village>) => void = () => undefined): number => {
      const v = village();
      setSkill(v.person(1), 'skill.smithing', 10);
      setSkill(v.person(2), 'skill.smithing', teacher);
      setSkill(v.person(2), 'skill.teaching', 20);
      prepare(v);
      train(v.world, content, v.person(1), { 'skill.smithing': 40 }, [v.person(2)]);
      expect(v.person(2).skills['skill.teaching']?.xp ?? 0).toBe(v.person(1).skills['skill.smithing']?.xp === 40 ? 0 : 6);
      return v.person(1).skills['skill.smithing']?.xp ?? 0;
    };
    // Base 25, and half of their skill in teaching.
    expect(gainedNextTo(90)).toBe(54);
    // The same rank teaches nothing, and nor do the dead.
    expect(gainedNextTo(20)).toBe(40);
    expect(gainedNextTo(90, ({ person }) => Object.assign(person(2), { alive: false }))).toBe(40);
  });

  it('is kept back by a bitter mentor, except from friends', () => {
    const { world, person } = village();
    person(2).traits = ['trait.bitter_mentor'];
    setSkill(person(2), 'skill.smithing', 90);
    setSkill(person(1), 'skill.smithing', 10);
    train(world, content, person(1), { 'skill.smithing': 20 }, [person(2)]);
    expect(person(1).skills['skill.smithing']?.xp).toBe(20);
    changeFeeling(person(2), 1, 15);
    train(world, content, person(1), { 'skill.smithing': 20 }, [person(2)]);
    expect(person(1).skills['skill.smithing']?.xp).toBeGreaterThan(40);
  });

  it('makes the first of each rank news, and every master', () => {
    const { world, person } = village();
    world.bestSkill = 79;
    const reach = (id: number, from: number): void => {
      setSkill(person(id), 'skill.tanning', from);
      train(world, content, person(id), { 'skill.tanning': xpCost(content, from) });
    };
    reach(1, 79);
    reach(2, 79);
    reach(1, 149);
    reach(2, 149);
    expect(world.chronicle.map(({ code, personId, value }) => [code, personId, value])).toEqual([
      ['tier_reached', 1, 80],
      ['tier_reached', 1, 150],
      ['tier_reached', 2, 150],
    ]);
  });

  it('happens while the village lives', () => {
    const simulation = new Simulation({ seed: 5, population: 10, content: gameContent });
    const before = structuredClone(simulation.world.people);
    runTicks(simulation, 5000);
    expect(simulation.world.people.every(({ level }) => level.value > 1)).toBe(true);
    const grew = simulation.world.people.filter(
      ({ skills }, index) => Object.entries(skills).some(([id, { value }]) => value > (before[index]?.skills[id as 'skill.x']?.value ?? 1)),
    );
    expect(grew.length).toBeGreaterThan(5);
  });
});

describe('effects', () => {
  const withEffects = (effects: readonly PersonEffect[]): ReturnType<typeof arrangeContent> =>
    arrangeContent({ ...gameContent, perks: [{ id: 'perk.x', label: 'X', kind: 'perk', unlock: { deed: 'deed.shifts', count: 2 }, effects }] });

  it('add flat changes first, then percentages, and need no code of their own', () => {
    const custom = withEffects([
      { id: 'modify_stat', statId: 'stat.strength', mode: 'pct', value: 50, when: null },
      { id: 'modify_stat', statId: 'stat.strength', mode: 'flat', value: 5, when: null },
    ]);
    const { world, person } = village();
    person(1).stats['stat.strength'] = { value: 10, xp: 0 };
    countDeed(world, custom, person(1), 'deed.shifts');
    expect(statOf(custom, person(1), 'stat.strength', now)).toBe(10);
    countDeed(world, custom, person(1), 'deed.shifts');
    countDeed(world, custom, person(1), 'deed.shifts');
    expect(person(1).perkIds).toEqual(['perk.x']);
    expect(statOf(custom, person(1), 'stat.strength', now)).toBe(22);
    expect(world.chronicle).toEqual([{ tick: 0, code: 'perk_earned', personId: 1, contentId: 'perk.x', value: 0 }]);
  });

  it('can depend on the place and on what happened', () => {
    const { person } = village();
    const ann = person(1);
    const strength = (context: Parameters<typeof strengthOf>[3]): number => strengthOf(content, ann, 100, context);
    const usual = strength(now);
    ann.perkIds = ['perk.rat_slayer'];
    expect(strength(now)).toBe(usual);
    expect(strength({ tick: 0, dungeonId: 'dungeon.thornwald_cellar' })).toBeGreaterThan(usual);
    ann.perkIds = ['perk.friend_avenger'];
    expect(strength(now)).toBe(usual);
    ann.memories.push({ tick: 0, code: 'ally_died', personId: 2 });
    expect(strength(now)).toBeGreaterThan(usual);
    expect(strength({ tick: 4800 })).toBe(usual);
  });

  it('bring a gift to light when it shows', () => {
    const { world, person } = village();
    person(1).giftId = 'gift.iron_gut';
    countDeed(world, content, person(1), 'deed.recoveries');
    expect(person(1).giftRevealed).toBe(true);
    expect(world.chronicle.map(({ code }) => code)).toEqual(['perk_earned', 'gift_revealed']);
  });

  it('let a second heartbeat cheat death once, and then not for a long time', () => {
    const { world, person } = village();
    expect(cheatsDeath(world, content, person(1))).toBe(false);
    person(1).giftId = 'gift.second_heartbeat';
    expect(cheatsDeath(world, content, person(1))).toBe(true);
    expect(person(1).giftRevealed).toBe(true);
    expect(cheatsDeath(world, content, person(1))).toBe(false);
    world.tick = 48_000;
    expect(cheatsDeath(world, content, person(1))).toBe(true);
  });

  it('leave a starting village about as strong as its jobs', () => {
    const { person } = village();
    for (let id = 1; id <= 10; id++) {
      const strength = strengthOf(content, person(id), 100, now);
      expect(strength).toBeGreaterThan(85);
      expect(strength).toBeLessThan(135);
    }
  });
});

describe('bargaining', () => {
  it('gets better prices, but the caravan can never be milked', () => {
    const visit = (appraising: number, item: 'item.leather' | 'item.hide', stock: number) => {
      const { simulation, world, person } = village();
      for (const { id } of world.people) {
        setSkill(person(id), 'skill.appraising', appraising);
      }
      Object.assign(world, { nextCaravanTick: 0, treasury: 400, moneyIssued: 400 });
      world.stock[item] = stock;
      // Until the caravan happens to be interested.
      while ((world.lastCaravanVisit?.bought[item] ?? world.lastCaravanVisit?.sold[item] ?? 0) === 0) {
        world.nextCaravanTick = world.tick;
        world.stock[item] = stock;
        world.marketPrice[item] = gameContent.items.find(({ id }) => id === item)?.basePrice ?? 0;
        simulation.advance(MS_PER_TICK);
      }
      const { bought, sold, coinsPaid, coinsEarned } = world.lastCaravanVisit ?? { bought: {}, sold: {}, coinsPaid: 0, coinsEarned: 0 };
      return { bought: bought as Record<string, number>, sold: sold as Record<string, number>, coinsPaid, coinsEarned };
    };
    const master = visit(900, 'item.leather', 30);
    const novice = visit(1, 'item.leather', 30);
    const price = ({ bought, coinsPaid }: typeof master): number => coinsPaid / (bought['item.leather'] ?? 1);
    expect(price(master)).toBeGreaterThan(price(novice));
    expect(price(master)).toBeLessThan(6);
    const hide = visit(900, 'item.hide', 0);
    expect(hide.coinsEarned / (hide.sold['item.hide'] ?? 1)).toBeGreaterThan(2);
  });
});

describe('the archive', () => {
  function dead(purse: number): ReturnType<typeof village> {
    const v = village();
    Object.assign(v.person(7), { alive: false, diedTick: 0, purse, lastJobId: 'job.guard', perkIds: ['perk.rat_slayer'] });
    Object.assign(v.world, { moneyIssued: purse });
    changeFeeling(v.person(1), 7, 30);
    v.person(1).memories.push({ tick: 0, code: 'ally_died', personId: 7 });
    return v;
  }

  it('takes someone in after a day, and their coins go to the treasury', () => {
    const { world, person } = dead(12);
    world.tick = 2399;
    runArchive(world, content);
    expect(world.archive).toEqual([]);
    world.tick = 2400;
    const { skills } = person(7);
    runArchive(world, content);
    expect(world.people.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 10]);
    const best = Math.max(...Object.values(skills).map(({ value }) => value));
    expect(world.archive).toEqual([
      {
        id: 7,
        name: 'Tilda',
        joinedTick: 0,
        diedTick: 0,
        cause: 'expedition',
        lastJobId: 'job.guard',
        bestSkillId: 'skill.appraising',
        bestSkillValue: best,
        perkIds: ['perk.rat_slayer'],
        giftId: null,
        estate: 12,
      },
    ]);
    expect(world).toMatchObject({ treasury: 12, moneyIssued: 12 });
    expect(world.chronicle).toMatchObject([{ code: 'person_archived', personId: 7, value: 12 }]);
    // Memories stay, feelings do not.
    expect(person(1).memories.at(-1)).toMatchObject({ code: 'ally_died', personId: 7 });
    expect(person(1).relationships).toEqual([]);
  });

  it('waits for whoever is still with them', () => {
    const { world, person } = dead(0);
    person(2).companionId = 7;
    world.tick = 5000;
    runArchive(world, content);
    expect(world.archive).toEqual([]);
  });

  it('refuses orders about the archived, also those that were waiting, and survives saving', () => {
    const { simulation, world } = dead(5);
    Object.assign(world.people[6] ?? {}, { activityId: null });
    world.tick = 2400;
    for (const activity of world.people) {
      activity.memories.splice(0, activity.memories.length, ...activity.memories.filter(({ code }) => code === 'ally_died'));
    }
    Object.assign(world, { nextCaravanTick: 9999 });
    simulation.pause();
    simulation.enqueue({ type: 'dismiss', personId: 7 });
    simulation.enqueue({ type: 'dismiss', personId: 7 });
    simulation.resume();
    runTicks(simulation, 1);
    expect(simulation.commandLog.map(({ rejected }) => rejected)).toEqual(['person_dead', 'person_dead']);
    const order = (personId: number): string => {
      try {
        simulation.enqueue({ type: 'dismiss', personId });
      } catch (error) {
        return (error as CommandError).code;
      }
      return 'accepted';
    };
    expect([order(7), order(99)]).toEqual(['person_dead', 'unknown_person']);
    const again = new Simulation({ save: simulation.exportSave(), content: gameContent });
    expect(again.hash()).toBe(simulation.hash());
    expect(again.world.archive).toHaveLength(1);
  });

  it('never gives an ID twice, and uses the names of the archived again only when all are taken', () => {
    const crowded: ContentPack = {
      ...fixtureContent,
      tiers: [{ id: 'tier.camp', label: 'Camp', minPopulation: 0, minBuildings: 0, maxHazard: 100, populationLimit: 20 }],
      zones: [{ id: 'zone.home', label: 'Home', heat: { landValue: 0, noise: 0, hazard: 0 } }],
      activities: [...fixtureContent.activities, { ...fixtureContent.activities[1], id: 'activity.raise', effect: { id: 'build_project' } }],
      buildings: [{ id: 'building.hut', label: 'Hut', zoneId: 'zone.home', coinCost: 1, stockCost: [], workTicks: 1, levelTable: sameAtEveryLevel(20, { landValue: 0, noise: 0, hazard: 0 }), ...plain }],
      village: { ...fixtureContent.village, start: [{ plotId: 1, buildingId: 'building.hut' }] },
      newcomers: { names: ['Yan', 'Zoe'], traitIds: [], maxTraits: 0, routineIds: ['routine.plain'] },
      events: [{ id: 'event.guest', label: 'Guest', chance: 100, chancePerHazard: 0, minTierId: null, effect: { id: 'welcome_newcomer' } }],
    };
    const simulation = new Simulation({ seed: 1, population: 1, content: crowded });
    const world = simulation.world as WorldState;
    runTicks(simulation, 52);
    const [, first] = world.people;
    Object.assign(first ?? {}, { alive: false, diedTick: world.tick, activityId: null, ticksRemaining: 0, companionId: null, reasons: [] });
    for (const person of world.people) {
      if (person.companionId === 2) {
        Object.assign(person, { companionId: null, activityId: null, ticksRemaining: 0 });
      }
    }
    runTicks(simulation, 200);
    expect(world.archive.map(({ id }) => id)).toEqual([2]);
    expect(world.people.map(({ id }) => id)).toEqual([1, 3, 4, 5, 6]);
    const names = world.people.map(({ name }) => name);
    expect(names[1]).not.toBe(first?.name);
    // Person 4 came while both names were taken, and person 5 after the archiving.
    expect([names[2], names[3], names[4]]).toEqual([null, first?.name, null]);
  });
});

describe('the chronicle', () => {
  it('keeps the newest milestones only', () => {
    const { world } = village();
    for (let tick = 0; tick < MILESTONES_KEPT + 5; tick++) {
      world.tick = tick;
      chronicle(world, 'rare_omen', {});
    }
    expect(world.chronicle).toHaveLength(MILESTONES_KEPT);
    expect(world.chronicle[0]?.tick).toBe(5);
  });

  it('tells of buildings and omens, and who came through one', () => {
    const { simulation, world, person } = village();
    Object.assign(world, { treasury: 200, moneyIssued: 200 });
    simulation.enqueue({ type: 'postBounty', dungeonId: 'dungeon.thornwald_cellar', reward: 50, minPartySize: 1 });
    simulation.enqueue({ type: 'setZone', plotId: 3, zoneId: 'zone.housing' });
    simulation.enqueue({ type: 'queueBuild', plotId: 3, buildingId: 'building.well' });
    Object.assign(person(5), { purse: 0 });
    for (let tick = 0; tick < 20_000 && !world.people.some(({ perkIds }) => perkIds.includes('perk.survived_the_tide')); tick++) {
      for (const expedition of world.expeditions) {
        expedition.omen = true;
      }
      simulation.advance(MS_PER_TICK);
    }
    expect(world.people.some(({ perkIds }) => perkIds.includes('perk.survived_the_tide'))).toBe(true);
    expect(world.chronicle).toContainEqual(expect.objectContaining({ code: 'building_completed', contentId: 'building.well', value: 3 }));
  });
});

describe('content that is gone', () => {
  it('takes gifts, perks, skills and stats with it', () => {
    const { simulation, world, person } = village();
    Object.assign(person(1), { giftId: 'gift.iron_gut', giftRevealed: true, perkIds: ['perk.rat_slayer', 'perk.master_builder'] });
    world.bestSkill = VALUE_MAX;
    const smaller = {
      ...gameContent,
      gifts: [],
      perks: gameContent.perks.filter(({ id }) => id !== 'perk.rat_slayer'),
      stats: gameContent.stats.filter(({ id }) => id !== 'stat.luck'),
      skills: gameContent.skills.filter(({ id }) => id !== 'skill.blade'),
    };
    const loaded = new Simulation({ save: simulation.exportSave(), content: smaller });
    expect(loaded.repairs).toEqual([
      { type: 'giftRemoved', personId: 1, giftId: 'gift.iron_gut' },
      { type: 'perkRemoved', personId: 1, perkId: 'perk.rat_slayer' },
      { type: 'skillRemoved', id: 'skill.blade' },
      { type: 'skillRemoved', id: 'stat.luck' },
    ]);
    expect(loaded.world.people[0]).toMatchObject({ giftId: null, giftRevealed: false, perkIds: ['perk.master_builder'] });
    loaded.resume();
    runTicks(loaded, 100);
    expect(() => loaded.exportSave()).not.toThrow();
  });
});
