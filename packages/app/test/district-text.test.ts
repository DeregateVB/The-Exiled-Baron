import { content } from '@exiled-baron/content';
import type { DistrictReport, EventReport } from '@exiled-baron/sim';
import { describe, expect, it } from 'vitest';
import type { PlotSnapshot, ProjectSnapshot } from '../src/protocol.ts';
import {
  buildingOption,
  createDistrictText,
  nextTierLine,
  plotLinks,
  plotUse,
  projectLine,
  villageLine,
} from '../src/ui/district-text.ts';
import { createFormatter } from '../src/ui/format.ts';

const format = createFormatter(content, 10, (id) => (id === 3 ? 'Wat' : null));
const text = createDistrictText(content);

const plotAt = (id: number, x: number, y: number, change: Partial<PlotSnapshot> = {}): PlotSnapshot => ({
  id,
  x,
  y,
  zoneId: null,
  buildingId: null,
  roadTo: [],
  riverTo: [],
  landValue: 10,
  noise: 0,
  hazard: 10,
  ...change,
});
const project: ProjectSnapshot = { plotId: 2, buildingId: 'building.smithy', workDone: 299, workTicks: 900 };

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
    expect(projectLine(project, 0, ['Wat', 'Ida'], text)).toBe('Smithy on plot 2: 33% done, Wat, Ida at work');
    expect(projectLine(project, 0, [], text)).toBe('Smithy on plot 2: 33% done, nobody is working on it');
    expect(projectLine(project, 1, ['Wat'], text)).toBe('Smithy on plot 2: 33% done, waiting its turn');
  });

  it('say what a building costs', () => {
    const options = content.buildings
      .filter(({ zoneId }) => zoneId !== 'zone.housing')
      .map((building) => buildingOption(building, format));
    expect(options).toEqual([
      'Farmstead (25 coins)',
      'Guild hall (60 coins, 2 Leather)',
      'Market square (50 coins)',
      'Smithy (40 coins, 2 Iron ingot)',
      'Watchtower (35 coins, 1 Leather)',
    ]);
  });
});

describe('news about the village', () => {
  const event = { type: 'event', tick: 754, coins: 0, goodsLost: {}, pressure: 0, newcomer: null } as const;

  it.each<[DistrictReport | EventReport, string]>([
    [{ type: 'built', tick: 754, plotId: 7, buildingId: 'building.well' }, 'Well finished on plot 7'],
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
    expect(format.event({ type: 'commandApplied', tick, command: { type: 'cancelBuild', plotId: 7 } })).toBe('0:02 You cancelled the building on plot 7');
    expect(format.event({ type: 'commandRejected', command: { type: 'cancelBuild', plotId: 7 }, reason: 'no_project' })).toBe('Order refused: nothing is being built on that plot');
  });
});
