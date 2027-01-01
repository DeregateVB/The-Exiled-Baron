import { parseArgs } from 'node:util';
import { content } from '@exiled-baron/content';
import { MS_PER_TICK, Simulation } from '@exiled-baron/sim';
import { toInteger } from './args.ts';

// Usage: npm run sim:headless -- --seed 1 --ticks 10000 --population 10
const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '1' },
    ticks: { type: 'string', default: '10000' },
    population: { type: 'string', default: '10' },
  },
});

const seed = toInteger('seed', values.seed);
const ticks = toInteger('ticks', values.ticks);
const population = toInteger('population', values.population);

const simulation = new Simulation({ seed, population, content });
for (let i = 0; i < ticks; i++) {
  simulation.advance(MS_PER_TICK);
}
console.log(`seed=${seed} population=${population} tick=${simulation.world.tick} hash=${simulation.hash()}`);
