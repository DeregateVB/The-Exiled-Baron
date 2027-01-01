import type { Page } from 'playwright';
// Types only: tools reads the messages the page receives, never the app's code.
import type { Response, Snapshot } from '../../app/src/protocol.ts';

/** Keeps the worker and everything it sends within reach of this check. */
export const SPY = `
  globalThis.responses = [];
  globalThis.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      globalThis.simWorker = this;
      this.addEventListener('message', ({ data }) => globalThis.responses.push(data));
    }
  };
`;

export const responses = (page: Page): Promise<Response[]> => page.evaluate<Response[]>('responses');

export async function latestSnapshot(page: Page): Promise<Snapshot> {
  const latest = (await responses(page)).findLast((response) => response.type === 'snapshot');
  if (!latest) {
    throw new Error('The worker sent no snapshot');
  }
  return latest.snapshot;
}

export async function waitForTick(page: Page, tick: number): Promise<void> {
  await page.waitForFunction(
    `responses.findLast(({ type }) => type === 'snapshot')?.snapshot.tick >= ${tick}`,
  );
}

export async function setPriority(page: Page, value: number): Promise<void> {
  await page.locator('#priority').fill(String(value));
}

/** Only while paused: otherwise a later snapshot may already follow the answer. */
export async function worldHash(page: Page): Promise<Extract<Response, { type: 'worldHash' }>> {
  await page.evaluate(`simWorker.postMessage({ type: 'requestWorldHash' })`);
  await page.waitForFunction(`responses.at(-1)?.type === 'worldHash'`);
  const answer = (await responses(page)).at(-1);
  if (answer?.type !== 'worldHash') {
    throw new Error('The worker did not report its hash');
  }
  return answer;
}
