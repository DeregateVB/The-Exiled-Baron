import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { type BuildingId, content } from '@exiled-baron/content';
import { toInteger } from './args.ts';
import { type BalanceOptions, type BalanceRun, costlyBuildings, playBalance } from './balance.ts';
import { summarize } from './balance-report.ts';

// Usage: npm run sim:balance -- --seeds 12 --days 40
// Plays every world with and without each building that costs upkeep from the start. Only reports: it never fails the build.
type Job = Omit<BalanceOptions, 'content'> & { readonly without: BuildingId | null };

/** Spreads the runs over the processor. Each depends only on its job, so their order changes nothing. */
async function playAll(jobs: readonly Job[]): Promise<BalanceRun[]> {
  const count = Math.min(Math.max(availableParallelism() - 1, 1), jobs.length);
  const parts = await Promise.all(
    Array.from({ length: count }, (_, index) => {
      const own = jobs.filter((_job, place) => place % count === index);
      return new Promise<BalanceRun[]>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: own });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
    }),
  );
  return jobs.map((_, place) => parts[place % count]?.[Math.floor(place / count)] as BalanceRun);
}

if (isMainThread) {
  const { values } = parseArgs({
    options: { seeds: { type: 'string', default: '12' }, days: { type: 'string', default: '40' } },
  });
  const seeds = toInteger('seeds', values.seeds, 1);
  const days = toInteger('days', values.days, 2);
  const jobs = (['careful', 'spender'] as const).flatMap((player) =>
    [null, ...costlyBuildings(content)].flatMap((without) =>
      Array.from({ length: seeds }, (_, index): Job => ({ seed: index + 1, days, player, without })),
    ),
  );
  const runs = await playAll(jobs);
  console.log(summarize(content, jobs.map((job, place) => ({ ...job, run: runs[place] as BalanceRun }))).join('\n'));
} else {
  parentPort?.postMessage((workerData as readonly Job[]).map((job) => playBalance({ ...job, content })));
}
