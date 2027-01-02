import { content } from '@exiled-baron/content';
import type { DistrictReport, EventReport, WorksCandidate, WorksOption } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { PlotSnapshot, ProjectSnapshot } from '../src/protocol.ts';
import {
  buildingOption,
  buildingState,
  createDistrictText,
  nextTierLine,
  plotLinks,
  plotUse,
  projectLine,
  villageLine,
  worksAbout,
  worksCheck,
  worksCommand,
  worksKey,
  worksOption,
} from '../src/ui/district-text.ts';
import { createFormatter, REFUSALS } from '../src/ui/format.ts';

const format = createFormatter(content, 10, (id) => (id === 3 ? 'Wat' : null));
const text = createDistrictText(content);

const plotAt = (id: number, x: number, y: number, change: Partial<PlotSnapshot> = {}): PlotSnapshot => ({
  id,
  x,
  y,
  zoneId: null,
  buildingId: null,
  level: 1,
  moduleIds: [],
  wear: 0,
  upkeep: 0,
  works: [],
  roadTo: [],
  riverTo: [],
  landValue: 10,
  noise: 0,
  hazard: 10,
  ...change,
});
const project: ProjectSnapshot = { plotId: 2, kind: 'build', buildingId: 'building.smithy', moduleId: null, replacesId: null, overseerId: null, workDone: 299, workTicks: 900 };

describe('the districts on the desk', () => {
  it('say how large the settlement is and what the next tier needs', () => {
    const village = { tierId: 'tier.hamlet', population: 10, beds: 12, buildings: 1, averageHazard: 8, plots: [], projects: [] } as const;
    expect(villageLine(village, text)).toBe('Hamlet: 10 people, 12 beds, 1 building, average hazard 8');
    expect(nextTierLine(content, 'tier.hamlet')).toBe(
      'Up to 14 people can live here now. Village needs 12 people, 4 buildings and an average hazard of 9 or less.',
    );
    expect(nextTierLine(content, 'tier.march')).toBe('Up to 30 people can live here now. There is no larger tier.');
  });

  it('say what stands or is being built on a plot', () => {
    expect(plotUse(plotAt(1, 0, 0), [project], text)).toBe('Empty');
    expect(plotUse(plotAt(2, 1, 0), [project], text)).toBe('Smithy 33%');
    expect(plotUse(plotAt(3, 2, 0, { buildingId: 'building.well' }), [project], text)).toBe('Well');
    expect(text.zone(null)).toBe('No zone');
    expect(text.building('building.gone')).toBe('building.gone');
  });

  it('point along roads and rivers', () => {
    const middle = plotAt(5, 1, 1, { roadTo: [2, 4, 6], riverTo: [8] });
    const plots = [plotAt(2, 1, 0), plotAt(4, 0, 1), middle, plotAt(6, 2, 1), plotAt(8, 1, 2)];
    expect(plotLinks(middle, plots)).toBe('Road ↑←→, River ↓');
    expect(plotLinks(plotAt(2, 1, 0), plots)).toBe('');
  });

  it('list projects with who is at work on the first', () => {
    expect(projectLine(project, 0, ['Wat', 'Ida'], text, format.person)).toBe('Smithy on plot 2: 33% done, Wat, Ida at work');
    expect(projectLine(project, 0, [], text, format.person)).toBe('Smithy on plot 2: 33% done, nobody is working on it');
    expect(projectLine(project, 1, ['Wat'], text, format.person)).toBe('Smithy on plot 2: 33% done, waiting its turn');
  });

  it('say what a building costs', () => {
    const options = content.buildings
      .filter(({ zoneId }) => zoneId !== 'zone.housing')
      .map((building) => buildingOption(building, format));
    expect(options).toEqual([
      'Guard Barracks (70 coins, 3 Leather)',
      'Dismantle Yard (45 coins, 1 Iron ingot)',
      'Farmstead (25 coins)',
      'Guild hall (60 coins, 2 Leather)',
      'Market square (50 coins)',
      'Smithy (40 coins, 2 Iron ingot)',
      "Wayfarer's Tavern (55 coins, 2 Leather)",
      'Watchtower (35 coins, 1 Leather)',
    ]);
  });
});

describe('works on the desk', () => {
  const barracks = plotAt(3, 2, 0, { buildingId: 'building.barracks', zoneId: 'zone.outskirt', upkeep: 3 });
  const level: WorksOption = { kind: 'upgrade', moduleId: null, replacesId: null, workTicks: 900, salvage: {}, blockedBy: null, candidates: [] };
  const cell: WorksOption = { ...level, kind: 'module', moduleId: 'module.cell_bars' };
  const swap: WorksOption = { ...cell, replacesId: 'module.training_dummies', salvage: { 'item.leather': 1 } };
  const removal: WorksOption = { ...cell, kind: 'remove', salvage: { 'item.iron_ingot': 1 } };
  const wat: WorksCandidate = { personId: 3, skill: 28, budgetLeft: 8, blockedBy: null, reasons: [] };
  const check = (option: WorksOption, candidate?: Partial<WorksCandidate>): string =>
    worksCheck(barracks, option, candidate && { ...wat, ...candidate }, content, format, REFUSALS);

  it('say what state a building is in', () => {
    expect(buildingState(barracks, content, text).slice(1)).toEqual(['Level 1 of 5', 'Upkeep: 3 coins per day', 'Modules: none (0 of 1 slot)']);
    const worn = { ...barracks, level: 2, wear: 50, moduleIds: ['module.cell_bars'] } as const;
    expect(buildingState(worn, content, text).slice(1)).toEqual([
      'Level 2 of 5',
      'Upkeep: 3 coins per day',
      'Wear: 50 of 100, worn out. It works one level lower. Days with upkeep repair it slowly.',
      'Modules: Iron Holding Cell (1 of 2 slots)',
    ]);
    expect(buildingState(plotAt(1, 0, 0, { buildingId: 'building.well' }), content, text)).toEqual(['No upkeep']);
    expect(buildingState(plotAt(1, 0, 0), content, text)).toEqual([]);
    expect(plotUse({ ...worn, wear: 100 }, [{ ...project, plotId: 3, kind: 'upgrade', buildingId: 'building.barracks' }], text)).toBe('Guard Barracks 2, in ruins, works 33%');
  });

  it('say what they cost, do and take', () => {
    expect(worksOption(barracks, level, content, format)).toBe('Level 2 (50 coins, 2 Leather)');
    expect(worksAbout(barracks, level, content, format)).toBe(
      'Upkeep goes from 3 to 4, module slots from 1 to 2, beds from 4 to 5. The building does more of what it does, good and bad. Someone must take charge: Guard captain with 30 in Shield. While the works go on, the building does nothing else.',
    );
    expect(worksOption(barracks, cell, content, format)).toBe('Iron Holding Cell (30 coins, 2 Iron ingot)');
    expect(worksAbout(barracks, cell, content, format)).toContain('Upkeep: 2 coins more per day. Someone must take charge: Guard captain with 20 in Shield.');
    expect(worksOption({ ...barracks, level: 5 }, { ...level, blockedBy: 'max_level' }, content, format)).toBe('The highest level is reached');
  });

  it('say why not, and what would help', () => {
    expect(check(level)).toBe('Nobody holds a job that covers this.');
    expect(check({ ...cell, blockedBy: 'no_free_slot' })).toBe('Not possible: the building has no free slot for a module.');
    expect(check(level, {})).toBe('Wat would take charge.');
    expect(check(level, { blockedBy: 'rank_too_low' })).toBe('Wat has 28 in Shield and needs 30.');
    expect(check(level, { blockedBy: 'over_budget_cap' })).toBe('Wat may still spend 8 coins today, and this costs 50. Raise the daily budget in their mandate.');
    expect(check(level, { blockedBy: 'person_away' })).toBe('Not possible under Wat: they are away on an expedition.');
    const reasons = [
      { code: 'trait', contentId: 'trait.greedy', personId: null, points: -80 },
      { code: 'trait', contentId: 'trait.gruff', personId: null, points: 30 },
      { code: 'allegiance', contentId: null, personId: null, points: -10 },
    ] as const;
    expect(check(cell, { blockedBy: 'staff_refused', reasons })).toBe('Wat refuses: greedy, not loyal enough.');
  });

  it('are listed with who is in charge', () => {
    const works = { ...project, plotId: 3, buildingId: 'building.barracks', overseerId: 3 } as const;
    expect(projectLine({ ...works, kind: 'upgrade' }, 1, [], text, format.person)).toBe('Next level of Guard Barracks on plot 3: 33% done, Wat in charge, waiting its turn');
    expect(projectLine({ ...works, kind: 'module', moduleId: 'module.cell_bars' }, 1, [], text, format.person)).toBe('Iron Holding Cell for Guard Barracks on plot 3: 33% done, Wat in charge, waiting its turn');
    const other = { ...works, kind: 'module', moduleId: 'module.cell_bars', replacesId: 'module.training_dummies' } as const;
    expect(projectLine(other, 1, [], text, format.person)).toBe('Iron Holding Cell in place of Weighted Sparring Racks for Guard Barracks on plot 3: 33% done, Wat in charge, waiting its turn');
    expect(projectLine({ ...other, kind: 'remove', replacesId: null }, 1, [], text, format.person)).toBe('Taking Iron Holding Cell out of Guard Barracks on plot 3: 33% done, Wat in charge, waiting its turn');
  });

  it('say what a swap and a removal take and give back, and order the right thing', () => {
    expect(worksOption(barracks, swap, content, format)).toBe('Iron Holding Cell in place of Weighted Sparring Racks (30 coins, 2 Iron ingot)');
    expect(worksAbout(barracks, swap, content, format)).toContain('Upkeep: 1 coin more per day. 1 Leather of the old one comes back. Someone must take charge: Guard captain with 20 in Shield.');
    expect(worksOption(barracks, removal, content, format)).toBe('Take out Iron Holding Cell (only work)');
    expect(worksAbout(barracks, removal, content, format)).toContain('Upkeep: 2 coins less per day. 1 Iron ingot comes back. Someone must take charge: Guard captain.');
    expect([level, cell, swap, removal].map((option) => worksCommand(option, 3, 5))).toEqual([
      { type: 'queueUpgrade', plotId: 3, personId: 5 },
      { type: 'queueModule', plotId: 3, moduleId: 'module.cell_bars', personId: 5 },
      { type: 'queueSwap', plotId: 3, moduleId: 'module.cell_bars', replacesId: 'module.training_dummies', personId: 5 },
      { type: 'queueRemoval', plotId: 3, moduleId: 'module.cell_bars', personId: 5 },
    ]);
    expect(new Set([level, cell, swap, removal].map(worksKey)).size).toBe(4);
    const cottage = plotAt(1, 0, 0, { buildingId: 'building.cottage' });
    expect(worksAbout(cottage, level, content, format)).toContain('Upkeep goes from 0 to 1, beds from 4 to 5.');
  });
});

describe('news about the village', () => {
  const event = { type: 'event', tick: 754, coins: 0, goodsLost: {}, pressure: 0, newcomer: null } as const;

  it.each<[DistrictReport | EventReport, string]>([
    [{ type: 'built', tick: 754, plotId: 7, buildingId: 'building.well' }, 'Well finished on plot 7'],
    [{ type: 'upgraded', tick: 754, plotId: 3, buildingId: 'building.barracks', level: 2 }, 'Guard Barracks on plot 3 reached level 2'],
    [{ type: 'installed', tick: 754, plotId: 3, buildingId: 'building.barracks', moduleId: 'module.cell_bars', replacedId: null, salvage: {} }, 'Iron Holding Cell installed in the Guard Barracks on plot 3'],
    [{ type: 'installed', tick: 754, plotId: 3, buildingId: 'building.barracks', moduleId: 'module.cell_bars', replacedId: 'module.training_dummies', salvage: { 'item.leather': 1 } }, 'Iron Holding Cell installed in the Guard Barracks on plot 3, in place of Weighted Sparring Racks. 1 Leather came back'],
    [{ type: 'removed', tick: 754, plotId: 3, buildingId: 'building.barracks', moduleId: 'module.cell_bars', salvage: { 'item.iron_ingot': 1 } }, 'Iron Holding Cell taken out of the Guard Barracks on plot 3. 1 Iron ingot came back'],
    [{ type: 'worksStopped', tick: 754, plotId: 3, buildingId: 'building.barracks', personId: 3 }, 'The works on the Guard Barracks stopped, because Wat is no longer in charge. What was not spent came back'],
    [{ type: 'unpaid', tick: 754, plotId: 3, buildingId: 'building.barracks', wear: 25 }, 'No coins for the upkeep of the Guard Barracks on plot 3: in need of repair'],
    [{ type: 'unpaid', tick: 754, plotId: 3, buildingId: 'building.barracks', wear: 50 }, 'No coins for the upkeep of the Guard Barracks on plot 3: worn out'],
    [{ type: 'unpaid', tick: 754, plotId: 3, buildingId: 'building.barracks', wear: 100 }, 'No coins for the upkeep of the Guard Barracks on plot 3: in ruins'],
    [{ type: 'tierChanged', tick: 754, from: 'tier.hamlet', to: 'tier.village' }, 'The settlement grew into: Village'],
    [{ type: 'tierChanged', tick: 754, from: 'tier.town', to: 'tier.hamlet' }, 'The settlement fell back to: Hamlet'],
    [{ ...event, eventId: 'event.newcomer', newcomer: { id: 11, name: 'Edda' } }, 'Newcomer: Edda came to live here'],
    [{ ...event, eventId: 'event.newcomer', newcomer: { id: 61, name: null } }, 'Newcomer: Person 61 came to live here'],
    [{ ...event, eventId: 'event.tax_day', coins: 12 }, 'Tax day: 12 coins for the treasury'],
    [{ ...event, eventId: 'event.poaching', goodsLost: { 'item.hide': 2 } }, 'Poaching: 2 Hide gone'],
    [{ ...event, eventId: 'event.monster_omen', pressure: 15 }, 'Monster omen: pressure of Thornwald Cellar up by 15'],
  ])('tells %o', (report, line) => {
    expect(format.event({ type: 'district', report })).toBe(`1:15 ${line}`);
  });

  it('confirms orders and says why one was refused', () => {
    const tick = 20;
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'setZone', plotId: 7, zoneId: 'zone.farm' } })).toBe('0:02 You zoned plot 7: Farm');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'queueBuild', plotId: 7, buildingId: 'building.farmstead' } })).toBe('0:02 You ordered a building on plot 7: Farmstead');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'cancelBuild', plotId: 7 } })).toBe('0:02 You cancelled the works on plot 7');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'queueUpgrade', plotId: 3, personId: 3 } })).toBe('0:02 You put Wat in charge of raising the building on plot 3');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'queueModule', plotId: 3, moduleId: 'module.cell_bars', personId: 3 } })).toBe('0:02 You put Wat in charge of a module on plot 3: Iron Holding Cell');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'queueSwap', plotId: 3, moduleId: 'module.cell_bars', replacesId: 'module.training_dummies', personId: 3 } })).toBe('0:02 You put Wat in charge of a module on plot 3: Iron Holding Cell in place of Weighted Sparring Racks');
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'queueRemoval', plotId: 3, moduleId: 'module.cell_bars', personId: 3 } })).toBe('0:02 You put Wat in charge of taking a module out on plot 3: Iron Holding Cell');
    expect(format.event({ type: 'commandRejected', command: { type: 'cancelBuild', plotId: 7 }, reason: 'no_project' })).toBe('Order refused: nothing is being built on that plot');
  });
});
