import { readFile } from 'node:fs/promises';
import { content } from '@exiled-baron/content';
import { type LoggedCommand, MS_PER_TICK, replay, Simulation } from '@exiled-baron/sim';
import type { Browser, BrowserContext, Page } from 'playwright';
import type { Response } from '../../app/src/protocol.ts';
import { latestSnapshot, responses, setPriority, SPY, waitForTick, worldHash } from './browser-page.ts';

/** Written by the merged code of Batch 4 (version 1), 5 (version 2), 6 (version 3), 7 (version 4), 8 (version 5), 9 (version 6), 10 (version 7), 11 (version 8) and 12 (version 9). */
const oldSave = (version: number): URL =>
  new URL(`../../sim/test/fixtures/save-v${version}.json`, import.meta.url);

type Report = (passed: boolean, text: string) => void;
type Ready = Extract<Extract<Response, { type: 'event' }>['event'], { type: 'ready' }>;

/** Counts the requests and answers them, because a headless browser always refuses. */
const PERSIST_SPY = `
  globalThis.persistCalls = 0;
  // Missing on the blank page that every tab starts with.
  if (globalThis.StorageManager) {
    StorageManager.prototype.persisted = async () => false;
    StorageManager.prototype.persist = async () => { globalThis.persistCalls += 1; return true; };
  }
`;

/** Saves, restores and shares a game between tabs in the built page, with the browser's real storage and locks. */
export async function checkSaves(browser: Browser, url: string, report: Report): Promise<void> {
  const checks = [
    checkBackups,
    checkVersion1Save,
    checkVersion2Save,
    checkVersion3Save,
    checkVersion4Save,
    checkVersion5Save,
    checkVersion6Save,
    checkVersion7Save,
    checkVersion8Save,
    checkVersion9Save,
    checkMarket,
    checkDistricts,
    checkWorks,
    checkHandOver,
    checkCrashedTab,
    checkHungTab,
  ];
  await Promise.all(
    checks.map(async (check) => {
      // A context has its own storage, like a separate browser.
      const context = await browser.newContext();
      context.setDefaultTimeout(15_000);
      await context.addInitScript(SPY + PERSIST_SPY);
      const errors: string[] = [];
      context.on('weberror', (error) => errors.push(error.error().message));
      await check(context, url, report);
      report(
        errors.length === 0,
        `saves: no page errors in ${check.name}${errors.map((error) => `\n- ${error}`).join('')}`,
      );
      await context.close();
    }),
  );
}

async function checkBackups(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await openTab(context, url);
  await waitForTick(page, 10);
  const callsBeforeClick = await page.evaluate<number>('persistCalls');
  await pause(page);
  await page.locator('#persistence', { hasText: 'keeps your backups' }).waitFor();
  const calls = await page.evaluate<number>('persistCalls');
  report(
    callsBeforeClick === 0 && calls === 1,
    `saves: persistent storage requested on the first click (${callsBeforeClick}, then ${calls})`,
  );

  const exported = await worldHash(page);
  const download = page.waitForEvent('download');
  await page.locator('#export').click();
  const save = await readFile(await (await download).path(), 'utf8');
  report(
    new Simulation({ save, content }).hash() === exported.hash,
    `saves: the exported file loads in Node with the same hash (${exported.hash})`,
  );

  await importSave(page, save.replace(`"tick":${exported.tick}`, '"tick":1'));
  await page.getByText('The file was not imported: it is damaged.').waitFor();
  report((await readyEvents(page)).length === 1, 'saves: a damaged file is refused');

  for (let count = 2; count <= 7; count++) {
    await importSave(page, save);
    await page.waitForFunction(`responses.filter((r) => r.event?.type === 'ready').length === ${count}`);
    await page.waitForFunction(`responses.at(-1)?.type === 'saving'`);
  }
  const keys = await backupKeys(page);
  report(keys.length === 5, `saves: 5 backups kept after 7 worlds (${keys.join(', ')})`);

  const newest = keys.at(-1) ?? '';
  await putBackup(page, newest, save.slice(0, 50));
  await page.reload();
  const [ready] = await waitForReady(page);
  const restored = await worldHash(page);
  report(
    ready?.origin === 'backup' &&
      ready.skipped.length === 1 &&
      ready.skipped[0]?.key === newest &&
      restored.hash === exported.hash &&
      (await latestSnapshot(page)).paused,
    `saves: after a reload the damaged ${newest} is skipped and tick ${restored.tick} restored, paused`,
  );

  await setPriority(page, 15);
  await page.locator('#toggle').click();
  await waitForTick(page, restored.tick + 30);
  await pause(page);
  const continued = await worldHash(page);
  const log = (await responses(page)).flatMap((response) =>
    response.type === 'event' && response.event.type === 'commandApplied'
      ? [{ tick: response.event.tick, command: response.event.command }]
      : [],
  );
  const inNode = replay({ save, content }, log, continued.tick).hash();
  report(
    log.length === 1 && inNode === continued.hash,
    `saves: continued to tick ${continued.tick} node=${inNode} chromium=${continued.hash}`,
  );

  for (const key of await backupKeys(page)) {
    await putBackup(page, key, 'damaged');
  }
  const damaged = await backupKeys(page);
  await page.reload();
  await page.getByText('None of your backups can be loaded').waitFor();
  const untouched = await backupKeys(page);
  await page.getByRole('button', { name: 'Start a new world' }).click();
  const [fresh] = await waitForReady(page);
  report(
    untouched.join() === damaged.join() && fresh?.origin === 'new',
    'saves: with only damaged backups, nothing is written until the player starts a new world',
  );
}

async function checkVersion1Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 1);
  // Wat was idling in that save, with 46 ticks to go.
  await page.locator('#toggle').click();
  await page.locator('#ticker').getByText('Wat: Working (was Idling)').waitFor();
  const { tick } = await latestSnapshot(page);
  report(tick >= 1046, `page: the ticker names who changed what they do (tick ${tick})`);
}

async function checkVersion2Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 2);
  await page.getByRole('button', { name: 'Osric', exact: true }).click();
  await page.getByText('Budget today: 0 of 12 coins spent').waitFor();
  const { inspected } = await latestSnapshot(page);
  report(
    inspected?.appointment?.loyalty === 50 && inspected.relationships.length > 0,
    'saves: people from a version 2 save keep their relationships and get a mandate',
  );
}

/** Also plays the guild through the page: that world has coins, and Runa, a guard, is about to finish her shift. */
async function checkVersion3Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 3);
  const start = await worldHash(page);
  const guild = page.getByRole('region', { name: 'Guild' });
  await guild.getByText('Treasury: 184 coins').waitFor();
  const post = async (reward: string): Promise<void> => {
    await guild.getByLabel('Reward').fill(reward);
    await guild.getByRole('button', { name: 'Post bounty' }).click();
  };
  await post('1.5');
  await post('60');
  await post('500');
  await post('25');
  await page.getByText('Paused, 5 orders take effect when you press Play').waitFor();
  report((await latestSnapshot(page)).treasury === 184, 'guild: a fractional reward is not sent, and bounties wait for Play');

  await page.locator('#toggle').click();
  await guild.getByText('Bounty 2, Thornwald Cellar: 25 coins in escrow.').waitFor();
  await page.locator('#ticker').getByText('Order refused: the treasury does not hold that many coins').waitFor();
  await guild.getByRole('button', { name: 'Cancel bounty 2' }).click();
  await guild.getByText('Bounty 2,').waitFor({ state: 'detached' });
  // The save has 15 ticks left of her shift.
  await page.locator('#ticker').getByText('Runa set out for Thornwald Cellar').waitFor();
  await guild.getByText('60 coins in escrow. Runa on the way').waitFor();
  const isLocked = await guild.getByRole('button', { name: 'Cancel bounty 1' }).isDisabled();
  await pause(page);
  const { bounties, people } = await latestSnapshot(page);
  report(
    isLocked && bounties.length === 1 && people[5]?.activityId === 'activity.expedition',
    'guild: one bounty is cancelled, and Runa sets out for the other, which then cannot be cancelled',
  );

  const end = await worldHash(page);
  const log = (await responses(page)).flatMap((response) =>
    response.type === 'event' && response.event.type === 'commandApplied'
      ? [{ tick: response.event.tick, command: response.event.command }]
      : [],
  );
  const save = await readFile(oldSave(3), 'utf8');
  const inNode = replay({ save, content }, log, end.tick).hash();
  report(
    inNode === end.hash,
    `guild: tick ${start.tick} to ${end.tick} node=${inNode} chromium=${end.hash}`,
  );
}

async function checkVersion4Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 4);
  const market = page.getByRole('region', { name: 'Market' });
  await market.getByRole('row', { name: 'Hide 8 2' }).waitFor();
  await market.getByText('Next visit in 4:00').waitFor();
  await market.getByText('It has not been here yet').waitFor();
  const { bounties, people } = await latestSnapshot(page);
  report(
    bounties.some(({ id, expedition }) => id === 7 && expedition !== null) && people[5]?.alive === false,
    'market: a version 4 save keeps its party and its dead, and gets prices and a caravan to come',
  );
}

async function checkVersion5Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 5);
  const districts = page.getByRole('region', { name: 'Districts' });
  await districts.getByText('Hamlet: 10 people, 12 beds, 1 building, average hazard').waitFor();
  const plots = await districts.getByRole('group', { name: 'Plots' }).getByRole('button').count();
  const { people, bounties, village } = await latestSnapshot(page);
  report(
    plots === 20 &&
      village.plots[7]?.buildingId === 'building.longhouse' &&
      people[1]?.recipeId === 'recipe.tan_leather' &&
      bounties.some(({ id, expedition }) => id === 6 && expedition !== null),
    'districts: a version 5 save keeps its work in progress and its party, and gets 20 plots with a longhouse',
  );
}

/** Runa died long before that save, so the first tick moves her from the list of people to the chronicle. */
async function checkVersion6Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 6);
  const inspector = page.getByRole('region', { name: 'Inspector' });
  const chronicle = page.getByRole('region', { name: 'Chronicle' });
  await chronicle.getByText('Nothing to tell yet').waitFor();
  await page.getByRole('button', { name: 'Berta', exact: true }).click();
  await inspector.getByText('Level 1, 0 of ').waitFor();
  await inspector.getByText(/^AGI \d+, DEX \d+, LUK \d+, STR \d+, VIT \d+$/).waitFor();
  await inspector.getByText('Gift: none known').waitFor();
  const skills = await inspector.locator('#inspector-skills li').count();
  const rows = await page.locator('#people tr').count();
  await page.getByRole('button', { name: 'Runa', exact: true }).waitFor();

  await page.locator('#toggle').click();
  await chronicle.getByText('Runa was laid to rest and left 20 coins to the treasury').waitFor();
  await chronicle.getByText(/^Runa\. Died on an expedition at 9:25\./).waitFor();
  await page.getByRole('button', { name: 'Runa', exact: true }).waitFor({ state: 'detached' });
  await pause(page);
  await chronicle.getByRole('button', { name: 'Village' }).click();
  const hidden = await chronicle.getByText('Runa was laid to rest').count();
  await chronicle.getByRole('button', { name: 'People' }).click();
  await chronicle.getByText('Runa was laid to rest').waitFor();

  const end = await worldHash(page);
  const save = await readFile(oldSave(6), 'utf8');
  const inNode = replay({ save, content }, await appliedCommands(page), end.tick);
  const rowsAfter = await page.locator('#people tr').count();
  const { people } = await latestSnapshot(page);
  report(
    inNode.hash() === end.hash &&
      skills === content.skills.length &&
      hidden === 0 &&
      rows === 14 &&
      rowsAfter === people.length &&
      !people.some(({ id }) => id === 6),
    `chronicle: a version 6 save gets skills, and Runa is archived with her coins, node=${inNode.hash()} chromium=${end.hash}`,
  );
}

/** Buildings from before there were levels stand as they were, and nothing planned can be chosen. */
async function checkVersion7Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 7);
  const districts = page.getByRole('region', { name: 'Districts' });
  await districts.getByText('11 people, 16 beds, 4 buildings').waitFor();
  const zones = await districts.getByLabel('Zone').locator('option').count();
  await districts.getByRole('button', { name: /^20 / }).click();
  await districts.getByLabel('Zone').selectOption('Housing');
  const offered = await districts.getByLabel('Building').locator('option').allTextContents();
  const jobs = await page.locator('option', { hasText: 'Treasurer' }).count();

  const { tick } = await latestSnapshot(page);
  await page.locator('#toggle').click();
  await waitForTick(page, tick + 100);
  await pause(page);
  const end = await worldHash(page);
  const save = await readFile(oldSave(7), 'utf8');
  const inNode = replay({ save, content }, await appliedCommands(page), end.tick);
  const isPlayable = ({ zoneId }: (typeof content.buildings)[number]): boolean => zoneId === 'zone.housing';
  report(
    inNode.hash() === end.hash &&
      zones === content.zones.length &&
      offered.length === content.buildings.filter(isPlayable).length &&
      jobs === 0,
    `levels: a version 7 save keeps its buildings and offers nothing planned, node=${inNode.hash()} chromium=${end.hash}`,
  );
}

/** Buildings from before there was upkeep are in good repair, and the work in progress goes on. */
async function checkVersion8Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 8);
  const districts = page.getByRole('region', { name: 'Districts' });
  await districts.getByText('Watchtower on plot 3: 5% done').waitFor();
  await districts.getByRole('button', { name: /^12 / }).click();
  await districts.getByText('No upkeep').waitFor();
  await districts.getByText(/^Modules: none \(0 of \d+ slots?\)$/).waitFor();
  const { tick, village } = await latestSnapshot(page);
  // Two orders were waiting in that save.
  await page.getByText('Paused, 2 orders take effect when you press Play').waitFor();
  await page.locator('#toggle').click();
  await waitForTick(page, tick + 100);
  await pause(page);
  const end = await worldHash(page);
  const save = await readFile(oldSave(8), 'utf8');
  const inNode = replay({ save, content }, await appliedCommands(page), end.tick);
  report(
    inNode.hash() === end.hash && village.plots.every(({ wear, level }) => wear === 0 && level === 1),
    `works: a version 8 save keeps its buildings in good repair, node=${inNode.hash()} chromium=${end.hash}`,
  );
}

const TAVERN_PLOT = 11;
const YARD_PLOT = 9;

/** Continues a save with modules, swaps one and takes another out through the page, cancels one of these, and sees both done. */
async function checkVersion9Save(context: BrowserContext, url: string, report: Report): Promise<void> {
  const page = await continueOldSave(context, url, report, 9);
  const { orderable, swapping, removing } = withSwap(await readFile(oldSave(9), 'utf8'));
  await importSave(page, orderable);
  await waitForReady(page, 2);
  const label = (id: string): string => content.modules.find((entry) => entry.id === id)?.label ?? id;
  const [pit, lantern, chute] = [label('module.brawl_pit'), label('module.watch_lantern'), label('module.slag_chute')];
  const districts = page.getByRole('region', { name: 'Districts' });
  const order = async (plotId: number, title: string): Promise<void> => {
    await districts.getByRole('button', { name: new RegExp(`^${plotId} `) }).click();
    const options = districts.locator('#works-kind').locator('option');
    await options.filter({ hasText: title }).waitFor({ state: 'attached' });
    const option = (await options.allTextContents()).find((text) => text.startsWith(title));
    await districts.locator('#works-kind').selectOption(option ?? '');
    await districts.getByText(/ would take charge\.$/).waitFor();
    await districts.getByRole('button', { name: 'Order works' }).click();
  };
  await order(TAVERN_PLOT, `${pit} in place of ${lantern}`);
  await order(YARD_PLOT, `Take out ${chute}`);
  await page.locator('#toggle').click();
  await districts.getByText(`${pit} in place of ${lantern} for Wayfarer's Tavern on plot ${TAVERN_PLOT}`).waitFor();
  await districts.getByText(`Taking ${chute} out of Dismantle Yard on plot ${YARD_PLOT}`).waitFor();
  await districts.getByRole('button', { name: 'Cancel works' }).click();
  await districts.getByText(`Taking ${chute} out of`).waitFor({ state: 'detached' });
  await pause(page);
  const end = await worldHash(page);
  const inNode = replay({ save: orderable, content }, await appliedCommands(page), end.tick);
  const plots = (await latestSnapshot(page)).village.plots;
  report(
    inNode.hash() === end.hash && plots.find(({ id }) => id === YARD_PLOT)?.moduleIds.join() === 'module.slag_chute',
    `works: a swap ordered, a removal ordered and cancelled, node=${inNode.hash()} chromium=${end.hash}`,
  );

  const moments = [
    { save: swapping, news: `${pit} installed in the Wayfarer's Tavern on plot ${TAVERN_PLOT}, in place of ${lantern}`, plotId: TAVERN_PLOT, left: 'module.brawl_pit' },
    { save: removing, news: `${chute} taken out of the Dismantle Yard on plot ${YARD_PLOT}`, plotId: YARD_PLOT, left: '' },
  ];
  for (const [index, { save, news, plotId, left }] of moments.entries()) {
    await importSave(page, save);
    await waitForReady(page, index + 3);
    await page.locator('#toggle').click();
    await page.locator('#ticker').getByText(news).waitFor();
    await pause(page);
    const reached = await worldHash(page);
    const again = replay({ save, content }, [], reached.tick);
    const shown = (await latestSnapshot(page)).village.plots.find(({ id }) => id === plotId);
    report(
      again.hash() === reached.hash && shown?.moduleIds.join() === left,
      `works: "${news}", node=${again.hash()} chromium=${reached.hash}`,
    );
  }
}

/** Plays until nothing is being built and everyone is home, and then until shortly before a swap and a removal are done. */
function withSwap(save: string): { orderable: string; swapping: string; removing: string } {
  const LEAD_WORK = 20;
  const simulation = new Simulation({ save, content });
  simulation.resume();
  const { world } = simulation;
  const playUntil = (isReached: () => boolean): void => {
    for (let tick = 0; !isReached(); tick++) {
      if (tick > 50_000) {
        throw new Error('The works are never done');
      }
      simulation.advance(MS_PER_TICK);
    }
  };
  playUntil(() => world.projects.length === 0 && world.expeditions.length === 0);
  const orderable = simulation.exportSave();
  const nearlyDone = (command: Parameters<typeof simulation.enqueue>[0]): string => {
    simulation.enqueue(command);
    simulation.advance(MS_PER_TICK);
    playUntil(() => world.projects.every(({ workDone, workTicks }) => workDone >= workTicks - LEAD_WORK));
    const text = simulation.exportSave();
    playUntil(() => world.projects.length === 0);
    return text;
  };
  return {
    orderable,
    swapping: nearlyDone({ type: 'queueSwap', plotId: TAVERN_PLOT, moduleId: 'module.brawl_pit', replacesId: 'module.watch_lantern', personId: 5 }),
    removing: nearlyDone({ type: 'queueRemoval', plotId: YARD_PLOT, moduleId: 'module.slag_chute', personId: 2 }),
  };
}

/** Orders a module that is refused and an upgrade through the page, cancels it, then plays the moment one is done. */
async function checkWorks(context: BrowserContext, url: string, report: Report): Promise<void> {
  const { orderable, nearlyDone } = withTavern(await readFile(oldSave(8), 'utf8'));
  const page = await openTab(context, url);
  await waitForTick(page, 10);
  await pause(page);
  await importSave(page, orderable);
  await waitForReady(page, 2);
  const districts = page.getByRole('region', { name: 'Districts' });
  const treasuryBefore = (await latestSnapshot(page)).treasury;
  await districts.getByRole('button', { name: new RegExp(`^${TAVERN_PLOT} `) }).click();
  await districts.getByText('Level 1 of 5').waitFor();
  const order = districts.getByRole('button', { name: 'Order works' });
  const pit = content.modules.find(({ id }) => id === 'module.brawl_pit')?.label ?? '';
  const label = (await districts.locator('#works-kind').locator('option').allTextContents()).find((text) =>
    text.startsWith(pit),
  );
  await districts.locator('#works-kind').selectOption(label ?? '');
  await districts.getByText(/^Gerold may still spend \d+ coins? today, and this costs 25\./).waitFor();
  await districts.getByLabel('In charge').locator('option', { hasText: 'Gerold' }).waitFor({ state: 'attached' });
  await order.click();
  await districts.locator('#works-kind').selectOption({ index: 0 });
  await districts.getByText('Osric would take charge.').waitFor();
  await order.click();
  await page.locator('#toggle').click();
  await districts.getByText(/^Next level of Wayfarer's Tavern on plot 11: \d+% done, Osric in charge/).waitFor();
  await districts.getByText('Not possible: there are works on that building already.').waitFor();
  await districts.getByRole('button', { name: 'Cancel works' }).click();
  await districts.getByText('Nothing is being built').waitFor();
  await pause(page);
  const commands = await appliedCommands(page);
  const rejections = (await responses(page)).flatMap((response) =>
    response.type === 'event' && response.event.type === 'commandRejected' ? [response.event.reason] : [],
  );
  const { treasury } = await latestSnapshot(page);
  const end = await worldHash(page);
  const inNode = replay({ save: orderable, content }, commands, end.tick);
  report(
    inNode.hash() === end.hash &&
      treasury === inNode.world.treasury &&
      treasury >= treasuryBefore - 1 &&
      rejections.join() === 'over_budget_cap',
    `works: an upgrade ordered and cancelled, a module refused (${rejections.join()}), node=${inNode.hash()} chromium=${end.hash}`,
  );

  await importSave(page, nearlyDone);
  await waitForReady(page, 3);
  await page.locator('#toggle').click();
  await page.locator('#ticker').getByText("Wayfarer's Tavern on plot 11 reached level 2").waitFor();
  await pause(page);
  const reached = await worldHash(page);
  const again = replay({ save: nearlyDone, content }, [], reached.tick);
  const tavern = (await latestSnapshot(page)).village.plots.find(({ id }) => id === TAVERN_PLOT);
  report(
    again.hash() === reached.hash && tavern?.level === 2,
    `works: a tavern reaches level 2, node=${again.hash()} chromium=${reached.hash}`,
  );
}

/** Builds a tavern and plays until the steward could raise it, and then until shortly before that is done. */
function withTavern(save: string): { orderable: string; nearlyDone: string } {
  const LEAD_WORK = 20;
  const MAX_TICKS = 100_000;
  const simulation = new Simulation({ save, content });
  simulation.resume();
  const { world } = simulation;
  const lastTick = world.tick + MAX_TICKS;
  const playUntil = (isReached: () => boolean, each: () => void = () => undefined): void => {
    while (!isReached()) {
      if (world.tick > lastTick) {
        throw new Error('The tavern is never raised');
      }
      each();
      simulation.advance(MS_PER_TICK);
    }
  };
  const tavern = world.plots.find(({ id }) => id === TAVERN_PLOT);
  const canRaise = (): boolean =>
    tavern?.buildingId != null &&
    simulation.worksOptions(tavern).some(
      ({ moduleId, candidates }) => moduleId === null && candidates.some(({ blockedBy }) => blockedBy === null),
    );
  const fundGuild = (): void => {
    if (world.tick % 50 === 0 && world.bounties.length === 0 && world.treasury >= 80) {
      simulation.enqueue({ type: 'postBounty', dungeonId: 'dungeon.thornwald_cellar', reward: 20, minPartySize: 1 });
    }
  };
  simulation.enqueue({ type: 'setZone', plotId: TAVERN_PLOT, zoneId: 'zone.market' });
  simulation.enqueue({ type: 'updateMandate', personId: 1, mandateScope: 'village', budgetCap: 90, riskTolerance: 1 });
  playUntil(() => world.projects.length === 0 && world.treasury >= 60);
  // Refused as long as there is not enough leather.
  playUntil(
    () => world.projects.length > 0,
    () => {
      if (world.tick % 50 === 0) {
        simulation.enqueue({ type: 'queueBuild', plotId: TAVERN_PLOT, buildingId: 'building.tavern' });
      }
      fundGuild();
    },
  );
  playUntil(canRaise, fundGuild);
  const orderable = simulation.exportSave();
  simulation.enqueue({ type: 'queueUpgrade', plotId: TAVERN_PLOT, personId: 1 });
  simulation.advance(MS_PER_TICK);
  playUntil(() => world.projects.every(({ workDone, workTicks }) => workDone >= workTicks - LEAD_WORK));
  return { orderable, nearlyDone: simulation.exportSave() };
}

/** Orders buildings through the page, then plays the moments in which one is finished and someone arrives. */
async function checkDistricts(context: BrowserContext, url: string, report: Report): Promise<void> {
  const save = await readFile(oldSave(3), 'utf8');
  const page = await openTab(context, url);
  await waitForTick(page, 10);
  await pause(page);
  await importSave(page, save);
  await waitForReady(page, 2);
  const districts = page.getByRole('region', { name: 'Districts' });
  const choose = async (plot: number): Promise<void> => {
    await districts.getByRole('button', { name: new RegExp(`^${plot} `) }).click();
    await districts.getByRole('heading', { name: `Plot ${plot},` }).waitFor();
  };
  const order = async (plot: number, building: RegExp): Promise<void> => {
    await choose(plot);
    await districts.getByLabel('Zone').selectOption('Housing');
    await districts.getByRole('button', { name: 'Set zone' }).click();
    const label = (await districts.getByLabel('Building').locator('option').allTextContents()).find(
      (text) => building.test(text),
    );
    await districts.getByLabel('Building').selectOption(label ?? '');
    await districts.getByRole('button', { name: 'Queue build' }).click();
  };
  await order(7, /^Well/);
  await order(9, /^Cottage/);
  // Two more were waiting in that save.
  await page.getByText('Paused, 6 orders take effect when you press Play').waitFor();
  await page.locator('#toggle').click();
  await districts.getByText('Cottage on plot 9: 0% done, waiting its turn').waitFor();
  await districts.getByRole('button', { name: 'Cancel works' }).click();
  await districts.getByText('Cottage on plot 9').waitFor({ state: 'detached' });
  await pause(page);
  const { treasury, village } = await latestSnapshot(page);
  const end = await worldHash(page);
  const inNode = replay({ save, content }, await appliedCommands(page), end.tick);
  report(
    inNode.hash() === end.hash &&
      treasury === inNode.world.treasury &&
      village.projects.length === 1 &&
      village.plots[8]?.zoneId === 'zone.housing',
    `districts: two buildings ordered and one cancelled, node=${inNode.hash()} chromium=${end.hash}`,
  );

  const moments = [
    { before: beforeNews(save, ({ type }) => type === 'built'), news: 'Well finished on plot 7' },
    { before: beforeNews(save, (entry) => entry.type === 'event' && entry.newcomer !== null), news: 'came to live here' },
  ];
  for (const [index, { before, news }] of moments.entries()) {
    await importSave(page, before);
    await waitForReady(page, index + 3);
    const people = await page.locator('#people tr').count();
    await page.locator('#toggle').click();
    await page.locator('#ticker').getByText(news).waitFor();
    await pause(page);
    const reached = await worldHash(page);
    const again = replay({ save: before, content }, [], reached.tick);
    const rows = await page.locator('#people tr').count();
    report(
      again.hash() === reached.hash && rows === again.world.people.length && rows === people + index,
      `districts: "${news}" with ${rows} people listed, node=${again.hash()} chromium=${reached.hash}`,
    );
  }
}

/** Builds a well and plays on until shortly before the first news of this kind. */
function beforeNews(
  save: string,
  isIt: (entry: Simulation['districtReports'][number]) => boolean,
): string {
  const LEAD_TICKS = 20;
  const MAX_TICKS = 100_000;
  const start = (): Simulation => {
    const simulation = new Simulation({ save, content });
    simulation.enqueue({ type: 'setZone', plotId: 7, zoneId: 'zone.housing' });
    simulation.enqueue({ type: 'queueBuild', plotId: 7, buildingId: 'building.well' });
    simulation.resume();
    return simulation;
  };
  const scout = start();
  const firstTick = scout.world.tick;
  while (!scout.districtReports.some(isIt)) {
    if (scout.world.tick > firstTick + MAX_TICKS) {
      throw new Error('That news never comes');
    }
    scout.advance(MS_PER_TICK);
  }
  const simulation = start();
  while (simulation.world.tick < scout.world.tick - LEAD_TICKS) {
    simulation.advance(MS_PER_TICK);
  }
  return simulation.exportSave();
}

/** What the page was told about its own orders, for a replay. */
async function appliedCommands(page: Page): Promise<LoggedCommand[]> {
  return (await responses(page)).flatMap((response) =>
    response.type === 'event' && response.event.type === 'commandApplied'
      ? [{ tick: response.event.tick, command: response.event.command }]
      : [],
  );
}

/** Plays the last moments before the caravan comes, in which someone also finishes a piece of work. */
async function checkMarket(context: BrowserContext, url: string, report: Report): Promise<void> {
  // Berta and Tilda are at work in it, and the caravan is due.
  const save = beforeCaravan(await readFile(oldSave(5), 'utf8'));
  const page = await openTab(context, url);
  await waitForTick(page, 10);
  await pause(page);
  await importSave(page, save);
  await waitForReady(page, 2);
  const start = await worldHash(page);
  await page.locator('#toggle').click();
  await page.locator('#ticker').getByText('The caravan came and ').waitFor();
  await page.locator('#ticker').getByText(/ made \d/).waitFor();
  await page.getByRole('region', { name: 'Market' }).getByText('Last visit at').waitFor();
  await pause(page);
  const end = await worldHash(page);
  const inNode = replay({ save, content }, [], end.tick);
  const shown = (await latestSnapshot(page)).market;
  report(
    inNode.hash() === end.hash && shown.prices['item.hide'] === inNode.world.marketPrice['item.hide'],
    `market: work and a caravan from tick ${start.tick} to ${end.tick} node=${inNode.hash()} chromium=${end.hash}`,
  );
}

/** Plays on, with bounties for materials, until someone finishes a piece of work around a caravan visit. */
function beforeCaravan(save: string): string {
  const LEAD_TICKS = 20;
  const WINDOW_TICKS = 100;
  const MAX_VISITS = 50;
  const simulation = new Simulation({ save, content });
  simulation.resume();
  for (let visit = 0; visit < MAX_VISITS; visit++) {
    const startTick = simulation.world.nextCaravanTick - LEAD_TICKS;
    while (simulation.world.tick < startTick) {
      const { tick, treasury, bounties } = simulation.world;
      // Not shortly before the visit, so that no order is waiting in the save.
      if (tick % 50 === 0 && tick < startTick - 1 && treasury >= 20 && bounties.length === 0) {
        simulation.enqueue({
          type: 'postBounty',
          dungeonId: 'dungeon.thornwald_cellar',
          reward: 20,
          minPartySize: 1,
        });
      }
      simulation.advance(MS_PER_TICK);
    }
    const before = simulation.exportSave();
    const earlier = simulation.economyReports.length;
    while (simulation.world.tick < startTick + WINDOW_TICKS) {
      simulation.advance(MS_PER_TICK);
    }
    if (simulation.economyReports.slice(earlier).some(({ type }) => type === 'crafted')) {
      return before;
    }
  }
  throw new Error('Nobody finishes a piece of work near the caravan');
}

/** What a player who last played an older version finds, and what a reload after an import opens. */
async function continueOldSave(
  context: BrowserContext,
  url: string,
  report: Report,
  version: number,
): Promise<Page> {
  const save = await readFile(oldSave(version), 'utf8');
  const migrated = new Simulation({ save, content }).hash();
  const page = await openTab(context, url);
  await waitForTick(page, 10);
  await pause(page);
  const before = await worldHash(page);

  await importSave(page, save);
  await waitForReady(page, 2);
  const imported = await worldHash(page);
  await page.getByRole('button', { name: 'Osric', exact: true }).waitFor();
  report(
    imported.hash === migrated && imported.hash !== before.hash,
    `saves: a version ${version} save is migrated as in Node (tick ${imported.tick}, ${migrated})`,
  );

  await page.waitForFunction(`responses.at(-2)?.type === 'saving' || responses.at(-1)?.type === 'saving'`);
  await page.reload();
  await waitForReady(page);
  const reloaded = await worldHash(page);
  report(
    reloaded.hash === migrated,
    `saves: a reload after an import opens the imported world, not the one before it`,
  );

  // The backup an older version left behind.
  for (const key of await backupKeys(page)) {
    await putBackup(page, key, save);
  }
  await page.reload();
  const [ready] = await waitForReady(page);
  const continued = await worldHash(page);
  report(
    ready?.origin === 'backup' && ready.skipped.length === 0 && continued.hash === migrated,
    `saves: a version ${version} backup in the browser is continued after an update`,
  );
  return page;
}

async function checkHandOver(context: BrowserContext, url: string, report: Report): Promise<void> {
  const first = await openTab(context, url);
  await waitForTick(first, 20);
  const second = await openTab(context, url);
  await second.getByText('The game is open in another tab').waitFor();
  report((await readyEvents(second)).length === 0, 'tabs: a second tab runs no world');

  await second.getByRole('button', { name: 'Play here instead' }).click();
  const [ready] = await waitForReady(second);
  await first.getByText('The game is open in another tab').waitFor();
  const left = await latestSnapshot(first);
  const taken = await latestSnapshot(second);
  report(
    ready?.origin === 'backup' && taken.tick === left.tick && left.tick >= 20,
    `tabs: a working tab hands over without losing a tick (${left.tick}, ${taken.tick})`,
  );

  await second.close();
  await waitForReady(first, 2);
  report((await latestSnapshot(first)).tick === taken.tick, 'tabs: closing a tab frees the game');

  await first.reload();
  await waitForReady(first);
  const blocked = (await responses(first)).some(({ type }) => type === 'blocked');
  report(!blocked, 'tabs: a reload does not find itself in the way');
}

async function checkCrashedTab(context: BrowserContext, url: string, report: Report): Promise<void> {
  const first = await openTab(context, url);
  await waitForTick(first, 10);
  const second = await openTab(context, url);
  await second.getByText('The game is open in another tab').waitFor();
  const crashed = first.waitForEvent('crash');
  void first.goto('chrome://crash').catch(() => undefined);
  await crashed;
  const [ready] = await waitForReady(second);
  report(ready?.origin === 'backup', 'tabs: the waiting tab continues by itself after a crash');
}

async function checkHungTab(context: BrowserContext, url: string, report: Report): Promise<void> {
  const first = await openTab(context, url);
  await waitForTick(first, 10);
  const second = await openTab(context, url);
  await second.getByText('The game is open in another tab').waitFor();

  // Long enough that the game is taken, short enough to see what the tab does afterwards.
  const hung = first
    .workers()[0]
    ?.evaluate('{ const end = Date.now() + 6000; while (Date.now() < end); }');
  const startedAt = performance.now();
  await second.getByRole('button', { name: 'Play here instead' }).click();
  await waitForReady(second);
  const seconds = (performance.now() - startedAt) / 1000;
  await second.locator('#toggle').click();
  const keys = await backupKeys(second);
  await hung;
  await first.getByText('The game is open in another tab').waitFor();
  await waitForTick(second, (await latestSnapshot(second)).tick + 10);
  report(
    seconds > 1.9 && seconds < 5 && (await backupKeys(second)).join() === keys.join(),
    `tabs: a hung tab loses the game after ${seconds.toFixed(1)} s and writes nothing when it wakes`,
  );
}

async function openTab(context: BrowserContext, url: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url);
  return page;
}

async function pause(page: Page): Promise<void> {
  await page.locator('#toggle', { hasText: 'Pause' }).click();
  await page.getByText('Paused', { exact: true }).waitFor();
}

async function importSave(page: Page, save: string): Promise<void> {
  await page.locator('#import-file').setInputFiles({
    name: 'save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(save),
  });
}

async function readyEvents(page: Page): Promise<Ready[]> {
  return (await responses(page)).flatMap((response) =>
    response.type === 'event' && response.event.type === 'ready' ? [response.event] : [],
  );
}

/** Waits until this many worlds have started here and the last one has sent a snapshot. */
async function waitForReady(page: Page, count = 1): Promise<Ready[]> {
  await page.waitForFunction(`
    responses.filter((r) => r.event?.type === 'ready').length >= ${count} &&
      responses.findLastIndex((r) => r.type === 'snapshot') >
        responses.findLastIndex((r) => r.event?.type === 'ready')
  `);
  return readyEvents(page);
}

/** Runs one request on the game's backups, past the game itself. */
function onBackups<T>(page: Page, request: string): Promise<T> {
  return page.evaluate<T>(`new Promise((resolve, reject) => {
    const open = indexedDB.open('exiled-baron');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction('backups', 'readwrite');
      const request = transaction.objectStore('backups').${request};
      transaction.oncomplete = () => { open.result.close(); resolve(request.result); };
      transaction.onabort = () => reject(transaction.error);
    };
  })`);
}

async function backupKeys(page: Page): Promise<string[]> {
  const keys = await onBackups<string[]>(page, 'getAllKeys()');
  const number = (key: string): number => Number(key.replace('backup-', ''));
  return keys.sort((a, b) => number(a) - number(b));
}

const putBackup = (page: Page, key: string, text: string): Promise<unknown> =>
  onBackups(page, `put(${JSON.stringify(text)}, ${JSON.stringify(key)})`);
