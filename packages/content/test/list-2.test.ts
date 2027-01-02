import { describe, expect, it } from 'vitest';
import { content } from '../src/index.ts';
import {
  type Habitat,
  type List2,
  type MonsterDef,
  list2,
  type PlannedDungeon,
  type PlannedEvent,
  validateList2,
} from '../src/list-2/index.ts';

const words = { status: 'planned', effect: 'Some.', failure: 'Some.', hook: 'Some.' } as const;
const forest: Habitat = { affinity: 'preferred', region: 'forbidden_forest', places: ['Forest'], also: ['Edge'], floors: null };
const anywhere: Habitat = { affinity: 'ubiquitous', region: null, places: ['Ruins'], also: [], floors: null };
const deep: Habitat = { affinity: 'strict', region: 'undercroft', places: [], also: [], floors: { from: 3, to: null } };
const dungeon: PlannedDungeon = {
  id: 'dungeon.test', label: 'Test', minRank: 1, statusIds: [], ...words, habitat: { ...deep, affinity: null, floors: { from: 1, to: 1 } },
};
const monster: MonsterDef = { id: 'monster.test', label: 'Test', minRank: 1, statusIds: ['status.test'], ...words, habitat: anywhere };
const event: PlannedEvent = {
  id: 'event.test', label: 'Test', minRank: 999, statusIds: [], ...words, branch: 'Test',
  hook: 'Names `boss.test`, `building.tavern`, `building.timber_camp`, `event.monster_omen`, `dungeon.thornwald_cellar` and `item.hide`.',
};

/** The smallest list that uses every kind of entry. */
const valid: List2 = {
  statuses: [{ id: 'status.test', label: 'Test', meaning: 'Some.', trigger: 'each_tick' }],
  dungeons: [dungeon],
  monsters: [monster],
  bosses: [{ ...monster, id: 'boss.test', habitat: forest }],
  rares: [{ ...monster, id: 'rare.test', habitat: deep }],
  events: [event],
};
const [status] = valid.statuses;
const livesIn = (habitat: Partial<Habitat>, from = forest): Partial<List2> => ({ monsters: [{ ...monster, habitat: { ...from, ...habitat } }] });

describe('validation of List 2', () => {
  it('accepts the list and the one used below', () => {
    expect(validateList2(list2, content)).toEqual([]);
    expect(validateList2(valid, content)).toEqual([]);
  });

  // Casts stand for what untyped data could hold.
  it.each<[string, Partial<List2>, string]>([
    ['an ID used twice', { monsters: [monster, monster] }, 'monster.test: duplicate ID'],
    ['the ID of a playable event', { events: [{ ...event, id: 'event.tax_day' }] }, 'event.tax_day: duplicate ID'],
    ['the ID of the playable dungeon', { dungeons: [{ ...dungeon, id: 'dungeon.thornwald_cellar' }] }, 'dungeon.thornwald_cellar: duplicate ID'],
    ['a status defined twice', { statuses: [...valid.statuses, ...valid.statuses] }, 'status.test: duplicate ID'],
    ['an ID of the wrong kind', { rares: [{ ...monster, id: 'boss.other' as 'rare.other' }] }, 'boss.other: ID must look like "rare.lower_snake_case"'],
    ['a badly written ID', { monsters: [{ ...monster, id: 'monster.Big-One' }] }, 'monster.Big-One: ID must look like'],
    ['a text that names an unknown building', { monsters: [{ ...monster, hook: 'See `building.lumber_yard`.' }] }, 'monster.test: refers to unknown building.lumber_yard'],
    ['a text that names an unknown monster', { events: [{ ...event, effect: 'See `monster.gone`.' }] }, 'event.test: refers to unknown monster.gone'],
    ['a text that names an unknown dungeon', { events: [{ ...event, failure: 'See dungeon.gone.' }] }, 'event.test: refers to unknown dungeon.gone'],
    ['a text that names an unknown status', { events: [{ ...event, effect: 'Causes `status.gone`.' }] }, 'event.test: refers to unknown status.gone'],
    ['the name that the file gave a playable event', { events: [{ ...event, hook: 'See `event.tax_collection`.' }] }, 'event.test: refers to unknown event.tax_collection'],
    ['a text that names an unknown kind of entry', { events: [{ ...event, hook: 'See `spell.fire`.' }] }, 'event.test: refers to unknown spell.fire'],
    ['a rank of 0', { monsters: [{ ...monster, minRank: 0 }] }, 'monster.test: minRank must be a whole number from 1 to 999'],
    ['a rank above the scale', { events: [{ ...event, minRank: 1000 }] }, 'event.test: minRank must be'],
    ['a fractional rank', { dungeons: [{ ...dungeon, minRank: 1.5 }] }, 'dungeon.test: minRank must be'],
    ['an unknown region', livesIn({ region: 'moon' as 'undercroft' }), 'monster.test: unknown region moon'],
    ['an unknown affinity', livesIn({ affinity: 'shy' as 'strict' }), 'monster.test: unknown affinity shy'],
    ['a monster without an affinity', livesIn({ affinity: null }), 'monster.test: needs an affinity'],
    ['a dungeon that moves', { dungeons: [{ ...dungeon, habitat: forest }] }, 'dungeon.test: a dungeon has no affinity'],
    ['something ubiquitous in one region', livesIn({ region: 'undercroft' }, anywhere), 'monster.test: has a region exactly if it is not ubiquitous'],
    ['something without a region', livesIn({ region: null }), 'monster.test: has a region exactly if it is not ubiquitous'],
    ['something ubiquitous without a kind of place', livesIn({ places: [] }, anywhere), 'monster.test: is ubiquitous, but names no places'],
    ['something strict that spills over', livesIn({ also: ['Caves'] }, deep), 'monster.test: only what prefers a region spills over'],
    ['an empty place', livesIn({ places: [' '] }), 'monster.test: names an empty place, or one twice'],
    ['a place named twice', livesIn({ places: ['Edge'] }), 'monster.test: names an empty place, or one twice'],
    ['floors outside the Undercroft', livesIn({ floors: { from: 1, to: 2 } }), 'monster.test: only the Undercroft has floors'],
    ['floors for something that roams', livesIn({ affinity: 'preferred' }, deep), 'monster.test: what is bound to floors must be strict'],
    ['a floor 0', livesIn({ floors: { from: 0, to: 2 } }, deep), 'monster.test: floors must be whole numbers from 1'],
    ['floors upside down', livesIn({ floors: { from: 3, to: 2 } }, deep), 'monster.test: floors must be whole numbers from 1'],
    ['a fractional floor', livesIn({ floors: { from: 1, to: 2.5 } }, deep), 'monster.test: floors must be whole numbers from 1'],
    ['an empty name', { monsters: [{ ...monster, label: ' ' }] }, 'monster.test: label is empty'],
    ['an empty effect', { monsters: [{ ...monster, effect: '' }] }, 'monster.test: effect is empty'],
    ['an empty failure', { monsters: [{ ...monster, failure: '' }] }, 'monster.test: failure is empty'],
    ['an empty hook', { monsters: [{ ...monster, hook: '' }] }, 'monster.test: hook is empty'],
    ['an empty branch', { events: [{ ...event, branch: '' }] }, 'event.test: branch is empty'],
    ['an entry with an unknown status', { monsters: [{ ...monster, statusIds: ['status.gone'] }] }, 'monster.test: refers to unknown status.gone'],
    ['the same status twice', { monsters: [{ ...monster, statusIds: ['status.test', 'status.test'] }] }, 'monster.test: names a status twice'],
    ['a status left over in a text', { monsters: [{ ...monster, effect: 'Bites. `[Status: Bleed]`' }] }, 'monster.test: effect holds a status tag'],
    ['a status without a meaning', { statuses: [{ ...status, id: 'status.test', label: 'Test', meaning: '', trigger: 'each_tick' }] }, 'status.test: meaning is empty'],
    ['a status with an unknown trigger', { statuses: [{ id: 'status.test', label: 'Test', meaning: 'Some.', trigger: 'never' as 'on_cast' }] }, 'status.test: unknown trigger never'],
    ['something that claims to be playable', { monsters: [{ ...monster, status: 'active' as 'planned' }] }, 'monster.test: must be planned or deferred'],
  ])('rejects %s', (_, change, message) => {
    expect(validateList2({ ...valid, ...change }, content).join('\n')).toContain(message);
  });
});

describe('List 2', () => {
  const { statuses, dungeons, monsters, bosses, rares, events } = list2;
  const entries = [...dungeons, ...monsters, ...bosses, ...rares, ...events];

  it('has every entry that is not in the game yet', () => {
    expect([dungeons, monsters, bosses, rares, events].map((list) => list.length)).toEqual([10, 270, 26, 37, 90]);
    // The file calls two events of the game by other names. The game keeps its own.
    const ids = entries.map(({ id }) => id);
    expect(ids).not.toContain('event.tax_collection');
    expect(ids).not.toContain('event.newcomer_arrival');
  });

  it('defers only what belongs to the era of hovercraft', () => {
    expect(entries.filter(({ status }) => status === 'deferred').map(({ id }) => id)).toEqual(['event.hover_lane_icing']);
  });

  it('sends the timber borer to the timber camp that exists', () => {
    expect(monsters.find(({ id }) => id === 'monster.bark_beetle_giant')?.failure).toContain('`building.timber_camp`');
  });

  it('has 20 statuses without numbers, and something for each of them', () => {
    expect(statuses).toHaveLength(20);
    const used = new Set(entries.flatMap(({ statusIds }) => statusIds));
    for (const hook of statuses) {
      expect(used, hook.id).toContain(hook.id);
      expect(Object.keys(hook)).toEqual(['id', 'label', 'meaning', 'trigger']);
      expect(hook.meaning).not.toMatch(/\d/);
    }
  });

  it('leaves the bosses and rares without a status as they are, and every monster has one', () => {
    const without = (list: typeof monsters | typeof bosses | typeof rares): number =>
      list.filter(({ statusIds }) => statusIds.length === 0).length;
    expect([without(monsters), without(bosses), without(rares)]).toEqual([0, 11, 12]);
  });
});

describe('the content pack', () => {
  it('still has only its own dungeon and events', () => {
    expect(content.dungeons.map(({ id }) => id)).toEqual(['dungeon.thornwald_cellar']);
    expect(content.events.map(({ id }) => id)).toEqual([
      'event.monster_omen', 'event.newcomer', 'event.poaching', 'event.road_toll', 'event.tax_day',
    ]);
  });
});
