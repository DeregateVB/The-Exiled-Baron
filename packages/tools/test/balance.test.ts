import { content } from '@exiled-baron/content';
import { describe, expect, it } from 'vitest';
import { costlyBuildings, playBalance } from '../src/balance.ts';
import { summarize } from '../src/balance-report.ts';

describe('the balance runs', () => {
  const options = { content, seed: 1, days: 8, player: 'careful' } as const;

  it('look at the buildings that cost upkeep from the first level on', () => {
    expect(costlyBuildings(content)).toEqual(['building.barracks', 'building.dismantle_yard', 'building.tavern']);
  });

  it('always come out the same, and leave out the building they are told to', () => {
    const run = playBalance(options);
    expect(playBalance(options)).toEqual(run);
    expect(run.reached['building.tavern 1']).toBeLessThan(8);
    expect(run.income).toBeGreaterThan(run.upkeepDue);
    expect(run.talks).toBeGreaterThan(run.quarrels);
    const without = playBalance({ ...options, without: 'building.tavern' });
    expect(without.reached['building.tavern 1']).toBeUndefined();
    expect(without.hash).not.toBe(run.hash);
  });

  it('say which targets are met and which are missed', () => {
    const run = playBalance({ ...options, days: 2 });
    const played = (['careful', 'spender'] as const).flatMap((player) =>
      [null, ...costlyBuildings(content)].map((without) => ({ player, seed: 1, without, run })),
    );
    const lines = summarize(content, played);
    expect(lines).toContain('  MET    no ruins and at most 5% missed upkeep: 0 ruins, 0.0% missed');
    // With and without are the same here, so nothing can show up.
    expect(lines.filter((line) => line.startsWith('  MISSED drawback'))).toHaveLength(8);
    expect(lines.filter((line) => line.startsWith('  MISSED level 3'))).toHaveLength(6);
  });
});
