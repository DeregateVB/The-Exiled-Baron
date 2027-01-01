import { fileURLToPath } from 'node:url';
import { content } from '@exiled-baron/content';
import { type LoggedCommand, replay, type WorldOptions } from '@exiled-baron/sim';
import { type Browser, chromium, type Page } from 'playwright';
import { build, preview } from 'vite';
import { latestSnapshot, responses, setPriority, SPY, waitForTick, worldHash } from './browser-page.ts';
import { checkSaves } from './check-browser-saves.ts';
import { checkRun, type RunResult } from './invariants.ts';

// Usage: npm run check:browser (builds the page first).
// Needs Chromium once: npx playwright install chromium

const SEEDS = [1, 2, 3, 4, 5];
const TICKS = 10_000;
const APP_ROOT = fileURLToPath(new URL('../../app', import.meta.url));
const INVARIANTS = fileURLToPath(new URL('./invariants.ts', import.meta.url));

let failures = 0;
function report(passed: boolean, text: string): void {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${text}`);
  if (!passed) {
    failures += 1;
    process.exitCode = 1;
  }
}

/** Runs the same scripted worlds here and in Chromium: same seed, same commands, same hash? */
async function compareScriptedRuns(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  await page.addScriptTag({ content: await bundleForBrowser(INVARIANTS) });
  for (const seed of SEEDS) {
    const stock = Object.fromEntries(content.items.map(({ id }) => [id, 100]));
    const options: WorldOptions = { seed, population: 10, content, treasury: 1000, stock };
    const inNode = checkRun(options, TICKS);
    const inChromium = await page.evaluate<RunResult>(
      `checks.checkRun(${JSON.stringify(options)}, ${TICKS})`,
    );
    report(
      inNode.hash !== null &&
        inNode.problems.length === 0 &&
        JSON.stringify(inChromium) === JSON.stringify(inNode),
      `scripted seed=${seed} tick=${inNode.ticks} commands=${inNode.commands} ` +
        `node=${inNode.hash} chromium=${inChromium.hash}` +
        [...inNode.problems, ...inChromium.problems].map((problem) => `\n- ${problem}`).join(''),
    );
  }
  await page.close();
}

async function bundleForBrowser(entry: string): Promise<string> {
  const output = await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, lib: { entry, formats: ['iife'], name: 'checks' } },
  });
  const [bundle] = Array.isArray(output) ? output : [output];
  if (!bundle || !('output' in bundle)) {
    throw new Error('The bundler returned no output');
  }
  return bundle.output[0].code;
}

/** Plays the built page for a few seconds like a player, then replays the same orders in Node. */
async function playBuiltPage(browser: Browser, url: string): Promise<void> {
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  await page.addInitScript(SPY);
  await page.goto(url);

  const toggle = page.locator('#toggle');
  await waitForTick(page, 20);
  const rows = await page.locator('#people tr').count();
  await setPriority(page, 90);
  await waitForTick(page, 60);

  await toggle.click();
  await page.getByText('Paused', { exact: true }).waitFor();
  const paused = await latestSnapshot(page);
  await setPriority(page, 100);
  await setPriority(page, 10);
  await page.getByText('Paused, 2 orders take effect when you press Play').waitFor();
  await page.waitForTimeout(1000);
  const stillPaused = await latestSnapshot(page);
  report(
    stillPaused.tick === paused.tick &&
      stillPaused.workPriority === 90 &&
      stillPaused.pendingCommandCount === 2,
    `page: a pause at tick ${paused.tick} holds for 1 s, with 2 orders waiting`,
  );

  await toggle.click();
  const target = paused.tick + 100;
  const startedAt = performance.now();
  await waitForTick(page, target);
  const seconds = (performance.now() - startedAt) / 1000;
  report(seconds > 9.5 && seconds < 11, `page: 100 ticks took ${seconds.toFixed(1)} s, expected 10`);
  await toggle.click();
  await page.getByText('Paused', { exact: true }).waitFor();
  const final = await latestSnapshot(page);
  report(final.workPriority === 10, `page: the last order is in force (${final.workPriority})`);

  const shown = await page.locator('#people td').allTextContents();
  const expected = final.people.map(
    ({ activityId }) => content.activities.find(({ id }) => id === activityId)?.label,
  );
  report(
    rows === 10 && JSON.stringify(shown) === JSON.stringify(expected),
    `page: ${rows} people listed with their current activity`,
  );

  await checkInspector(page);
  await checkOffice(page);
  // Afterwards, so that it would also notice if inspecting changed the world.
  await compareWithReplay(page);
  report(errors.length === 0, `page: no errors${errors.map((error) => `\n- ${error}`).join('')}`);
  await page.close();
}

/** Opens one person of the cast by keyboard and looks for what the snapshot says about them. */
async function checkInspector(page: Page): Promise<void> {
  const [, berta] = content.cast;
  const button = page.getByRole('button', { name: berta?.name ?? '', exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  const inspector = page.getByRole('region', { name: 'Inspector' });
  await inspector.getByRole('heading', { name: berta?.name ?? '' }).waitFor();
  const { inspected } = await latestSnapshot(page);
  const lines = await inspector.getByRole('listitem').allTextContents();
  const reasons = await inspector.locator('#inspector-reasons li').count();
  report(
    (await button.getAttribute('aria-pressed')) === 'true' &&
      inspected?.id === 2 &&
      reasons === inspected.reasons.length &&
      reasons > 0 &&
      lines.includes('You appointed Osric as Steward') &&
      lines.includes('Osric appointed Berta as Foreman') &&
      lines.some((line) => line.endsWith(' Appointed by Osric')),
    `page: the inspector explains ${berta?.name}: ${lines.slice(0, reasons).join(', ')}`,
  );
}

/** Appoints, changes a mandate and dismisses through the form, while paused, then lets the orders apply. */
async function checkOffice(page: Page): Promise<void> {
  const inspector = page.getByRole('region', { name: 'Inspector' });
  const choose = async (name: string): Promise<void> => {
    await page.getByRole('button', { name, exact: true }).click();
    await inspector.getByRole('heading', { name }).waitFor();
  };
  const tilda = content.cast.findIndex(({ name }) => name === 'Tilda') + 1;
  const before = await latestSnapshot(page);

  await choose('Tilda');
  await inspector.getByLabel('Job').selectOption('Guard');
  await inspector.getByLabel('Scope').selectOption('their crew');
  await inspector.getByLabel('Risk').selectOption('bold');
  await inspector.getByLabel('Coins per day').fill('1.5');
  await inspector.getByRole('button', { name: 'Appoint' }).click();
  const afterFraction = await latestSnapshot(page);
  await inspector.getByLabel('Coins per day').fill('5');
  await inspector.getByRole('button', { name: 'Appoint' }).click();
  await choose('Berta');
  await inspector.getByLabel('Coins per day').fill('9');
  await inspector.getByRole('button', { name: 'Update mandate' }).click();
  await choose('Osric');
  await inspector.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByText('Paused, 3 orders take effect when you press Play').waitFor();
  const waiting = await latestSnapshot(page);
  const jobs = ({ people }: typeof before): string => people.map(({ jobId }) => jobId).join();
  report(
    afterFraction.pendingCommandCount === 0 && jobs(waiting) === jobs(before),
    'page: a fractional budget is not sent, and orders about jobs wait for Play',
  );

  await page.locator('#toggle').click();
  await waitForTick(page, before.tick + 5);
  await page.locator('#toggle').click();
  await page.getByText('Paused', { exact: true }).waitFor();
  const lines = async (name: string): Promise<string[]> => {
    await choose(name);
    return inspector.getByRole('listitem').allTextContents();
  };
  const osric = await lines('Osric');
  const berta = await lines('Berta');
  const after = await lines('Tilda');
  report(
    osric.includes('Holds no role') &&
      osric.some((line) => line.endsWith(' Dismissed by you')) &&
      berta.includes('You appointed Berta as Foreman') &&
      berta.some((line) => line.endsWith('of 9 coins spent')) &&
      berta.some((line) => line.includes('Osric lost their job')) &&
      after.includes('You appointed Tilda as Guard') &&
      after.includes('Mandate: their crew, bold') &&
      (await latestSnapshot(page)).people[tilda - 1]?.jobId === 'job.guard',
    `page: Tilda is appointed, Osric dismissed, and Berta moves up: ${after.slice(-4).join(', ')}`,
  );
}

async function compareWithReplay(page: Page): Promise<void> {
  const answer = await worldHash(page);
  const all = await responses(page);
  const log: LoggedCommand[] = [];
  let seed: number | null = null;
  for (const response of all) {
    if (response.type === 'event' && response.event.type === 'ready') {
      seed = response.event.seed;
    } else if (response.type === 'event' && response.event.type === 'commandApplied') {
      log.push({ tick: response.event.tick, command: response.event.command });
    }
  }
  if (seed === null) {
    throw new Error('The worker did not report its seed');
  }
  const { people } = await latestSnapshot(page);
  const inNode = replay({ seed, population: people.length, content }, log, answer.tick).hash();
  report(
    log.length === 6 && answer.hash === inNode,
    `page: seed=${seed} tick=${answer.tick} commands=${log.length} node=${inNode} chromium=${answer.hash}`,
  );
}

const browser = await chromium.launch();
const server = await preview({ root: APP_ROOT, logLevel: 'error' });
try {
  const url = server.resolvedUrls?.local[0];
  if (!url) {
    throw new Error('The preview server has no address');
  }
  console.log(`Node ${process.versions.node}, Chromium ${browser.version()}`);
  await compareScriptedRuns(browser);
  await Promise.all([playBuiltPage(browser, url), checkSaves(browser, url, report)]);
} finally {
  await browser.close();
  await server.close();
}
console.log(failures === 0 ? 'All browser checks passed.' : `${failures} browser checks failed.`);
