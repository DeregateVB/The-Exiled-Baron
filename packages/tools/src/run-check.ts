import { parseArgs } from 'node:util';
import { content } from '@exiled-baron/content';
import { toInteger } from './args.ts';
import { checkRun } from './invariants.ts';

// Usage: npm run sim:check -- --seeds 5 --ticks 10000 --population 10
const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: '5' },
    ticks: { type: 'string', default: '10000' },
    population: { type: 'string', default: '10' },
  },
});

const seeds = toInteger('seeds', values.seeds, 1);
const ticks = toInteger('ticks', values.ticks, 2);
const population = toInteger('population', values.population, 1);
// Something to hold, so the money and stock rules look at more than zeros.
const stock = Object.fromEntries(content.items.map(({ id }) => [id, 100]));

let failures = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const result = checkRun({ seed, population, content, treasury: 1000, stock }, ticks);
  const expeditions = Object.entries(result.outcomes)
    .map(([outcome, count]) => `${outcome}:${count}`)
    .join(',');
  const { crafted, skipped, caravans } = result.economy;
  const { built, events, newcomers, tierChanges, upgraded, installed, swapped, removed, stopped, unpaid } = result.village;
  const { archived, perks, bestSkill } = result.history;
  const summary = `seed=${seed} population=${population} tick=${result.ticks} commands=${result.commands} living=${result.living} expeditions=${expeditions} crafted=${crafted} skipped=${skipped} caravans=${caravans} built=${built} events=${events} newcomers=${newcomers} tiers=${tierChanges} upgraded=${upgraded} installed=${installed} swapped=${swapped} removed=${removed} stopped=${stopped} unpaid=${unpaid} archived=${archived} perks=${perks} best=${bestSkill}`;
  if (result.problems.length === 0) {
    console.log(`PASS ${summary} hash=${result.hash}`);
  } else {
    failures += 1;
    console.error(`FAIL ${summary}\n${result.problems.map((problem) => `- ${problem}`).join('\n')}`);
  }
}
console.log(`${seeds - failures} of ${seeds} seeds passed.`);
if (failures > 0) {
  process.exitCode = 1;
}
