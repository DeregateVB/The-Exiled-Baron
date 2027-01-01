import { content } from '@exiled-baron/content';
import { Simulation } from '@exiled-baron/sim';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OwnedStorage } from '../src/platform/indexeddb-storage.ts';
import type { TabLock, TabLockHandlers } from '../src/platform/tab-lock.ts';
import type { Response } from '../src/protocol.ts';
import { BACKUP_INTERVAL_MS, HIDDEN_BACKUP_MIN_MS } from '../src/worker/backup-keeper.ts';
import { GameSession } from '../src/worker/game-session.ts';

const SEED = 20270101;
const OTHER = new Simulation({ seed: 7, population: 3, content });
OTHER.advance(1000);
const OTHER_SAVE = OTHER.exportSave();

class MemoryStorage implements OwnedStorage {
  readonly entries: Map<string, string>;
  /** When set, writes fail as a full disk would. */
  full = false;
  closed = false;
  constructor(entries: Map<string, string>) {
    this.entries = entries;
  }
  async list(): Promise<string[]> {
    return [...this.entries.keys()];
  }
  async read(key: string): Promise<string | null> {
    return this.entries.get(key) ?? null;
  }
  async write(key: string, text: string): Promise<void> {
    if (this.full) {
      throw new Error('Disk full');
    }
    this.entries.set(key, text);
  }
  async remove(key: string): Promise<void> {
    this.entries.delete(key);
  }
  close(): void {
    this.closed = true;
  }
}

/** Gives the test the browser's side of the lock. */
class FakeLock implements TabLock {
  handlers: TabLockHandlers | null = null;
  takeOvers = 0;
  start(handlers: TabLockHandlers): void {
    this.handlers = handlers;
  }
  takeOver(): void {
    this.takeOvers += 1;
  }
}

let clock: number;
let entries: Map<string, string>;
let storage: MemoryStorage;
let lock: FakeLock;
let sent: Response[];
let session: GameSession;

beforeEach(() => {
  clock = 1000;
  entries = new Map();
  openTab();
});

/** A fresh page on the same browser data. */
function openTab(options: { lock?: null; openStorage?: () => Promise<OwnedStorage> } = {}): void {
  storage = new MemoryStorage(entries);
  lock = new FakeLock();
  const responses: Response[] = [];
  sent = responses;
  session = new GameSession({
    content,
    now: () => clock,
    send: (response) => responses.push(response),
    lock,
    openStorage: async () => storage,
    ...options,
  });
}

/** Lets everything that waits for storage finish. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

async function start(): Promise<void> {
  session.receive({ type: 'start', seed: SEED, population: 10 });
  lock.handlers?.onHeld();
  await settle();
}

async function play(ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += 1000) {
    clock += 1000;
    session.wake();
  }
  await settle();
}

function last<T extends Response['type']>(type: T): Extract<Response, { type: T }> | undefined {
  return sent.findLast((response): response is Extract<Response, { type: T }> => response.type === type);
}

const tick = (): number | undefined => last('snapshot')?.snapshot.tick;
const ready = () =>
  sent.flatMap((response) =>
    response.type === 'event' && response.event.type === 'ready' ? [response.event] : [],
  );
const worldSeed = (save: string | undefined): number =>
  new Simulation({ save: save ?? '', content }).world.seed;

describe('starting', () => {
  it('starts a new world and backs it up at once if there are no backups', async () => {
    await start();
    expect(ready()).toMatchObject([{ seed: SEED, origin: 'new', skipped: [] }]);
    expect(last('snapshot')?.snapshot.paused).toBe(false);
    expect([...entries.keys()]).toEqual(['backup-1']);
    expect(last('saving')?.status).toEqual({ state: 'saved', tick: 0 });
  });

  it('runs nothing before it has the lock', async () => {
    session.receive({ type: 'start', seed: SEED, population: 10 });
    lock.handlers?.onWaiting();
    await play(5000);
    expect(sent).toEqual([{ type: 'blocked', reason: { type: 'openElsewhere' } }]);
    session.receive({ type: 'takeOver' });
    expect(lock.takeOvers).toBe(1);
  });

  it('continues from the newest backup, paused, without storing it again', async () => {
    entries.set('backup-3', OTHER_SAVE);
    await start();
    expect(ready()).toMatchObject([{ seed: 7, origin: 'backup', skipped: [] }]);
    expect(last('snapshot')?.snapshot).toMatchObject({ tick: 10, paused: true });
    await play(BACKUP_INTERVAL_MS * 2);
    expect(tick()).toBe(10);
    expect([...entries.keys()]).toEqual(['backup-3']);
  });

  it('falls back to an older backup and names the damaged one', async () => {
    entries.set('backup-3', OTHER_SAVE).set('backup-4', OTHER_SAVE.slice(0, 40));
    await start();
    expect(ready()).toMatchObject([
      { seed: 7, origin: 'backup', skipped: [{ key: 'backup-4', reason: 'not-a-save' }] },
    ]);
  });

  it('overwrites nothing if no backup loads, until the player starts a new world', async () => {
    entries.set('backup-1', 'damaged');
    await start();
    await play(BACKUP_INTERVAL_MS * 2);
    session.receive({ type: 'pageHidden' });
    await settle();
    expect(last('blocked')?.reason.type).toBe('noLoadableBackup');
    expect(ready()).toEqual([]);
    expect([...entries]).toEqual([['backup-1', 'damaged']]);
    session.receive({ type: 'startNewWorld' });
    await settle();
    expect(ready()).toMatchObject([{ seed: SEED, origin: 'new' }]);
    expect([...entries.keys()]).toEqual(['backup-1', 'backup-2']);
  });

  it('can import a file if no backup loads', async () => {
    entries.set('backup-1', 'damaged');
    await start();
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    await settle();
    expect(ready()).toMatchObject([{ seed: 7, origin: 'import' }]);
  });

  it.each([
    ['there are no locks', { lock: null }],
    ['the database does not open', { openStorage: () => Promise.reject(new Error('Blocked')) }],
  ])('plays without saving if %s', async (_, options) => {
    openTab(options);
    await start();
    await play(BACKUP_INTERVAL_MS * 2);
    expect(tick()).toBeGreaterThan(1000);
    expect(last('saving')?.status.state).toBe('unavailable');
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    await settle();
    expect(ready().at(-1)).toMatchObject({ seed: 7, origin: 'import' });
    expect(entries.size).toBe(0);
  });

  it('leaves backups alone if they cannot be read', async () => {
    entries.set('backup-1', OTHER_SAVE);
    storage.read = () => Promise.reject(new Error('Disk error'));
    await start();
    await play(BACKUP_INTERVAL_MS * 2);
    expect(last('saving')?.status).toEqual({ state: 'unavailable', message: 'Disk error' });
    expect([...entries]).toEqual([['backup-1', OTHER_SAVE]]);
    expect(storage.closed).toBe(true);
  });
});

describe('backing up', () => {
  it('backs up regularly and keeps 5', async () => {
    await start();
    await play(BACKUP_INTERVAL_MS - 1000);
    expect(entries.size).toBe(1);
    await play(1000);
    expect(entries.size).toBe(2);
    await play(BACKUP_INTERVAL_MS * 8);
    expect([...entries.keys()]).toEqual([6, 7, 8, 9, 10].map((number) => `backup-${number}`));
  });

  it('continues after a reload where the last backup was made', async () => {
    await start();
    await play(BACKUP_INTERVAL_MS + 50_000);
    openTab();
    await start();
    expect(tick()).toBe(BACKUP_INTERVAL_MS / 100);
  });

  it('backs up when the page is hidden, but not for every glance at another tab', async () => {
    await start();
    await play(HIDDEN_BACKUP_MIN_MS - 1000);
    session.receive({ type: 'pageHidden' });
    await settle();
    expect(entries.size).toBe(1);
    await play(1000);
    session.receive({ type: 'pageHidden' });
    session.receive({ type: 'pageHidden' });
    await settle();
    expect(entries.size).toBe(2);
  });

  it('ignores a hidden page before a world runs', () => {
    session.receive({ type: 'pageHidden' });
    expect(sent).toEqual([]);
  });

  it('reports a failed backup, plays on, and tries again', async () => {
    await start();
    storage.full = true;
    await play(BACKUP_INTERVAL_MS);
    expect(last('saving')?.status).toEqual({ state: 'failed', message: 'Disk full' });
    expect(entries.size).toBe(1);
    storage.full = false;
    await play(BACKUP_INTERVAL_MS);
    expect(last('saving')?.status).toEqual({ state: 'saved', tick: 2400 });
  });
});

describe('export and import', () => {
  it('exports a save that loads as the same world', async () => {
    await start();
    await play(5000);
    session.receive({ type: 'exportSave' });
    session.receive({ type: 'requestWorldHash' });
    const save = last('saveExported')?.save ?? '';
    expect(new Simulation({ save, content }).hash()).toBe(last('worldHash')?.hash);
  });

  it('backs up the current world, then replaces it and stores the imported one', async () => {
    await start();
    await play(5000);
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    await settle();
    expect(ready().at(-1)).toMatchObject({ seed: 7, origin: 'import' });
    expect(last('snapshot')?.snapshot).toMatchObject({ tick: 10, paused: true });
    expect([...entries.keys()]).toEqual(['backup-1', 'backup-2', 'backup-3']);
    expect(new Simulation({ save: entries.get('backup-2') ?? '', content }).world.tick).toBe(50);
    expect(entries.get('backup-3')).toBe(OTHER_SAVE);
  });

  it('refuses a damaged file and keeps the current world', async () => {
    await start();
    session.receive({ type: 'importSave', save: OTHER_SAVE.replace('"tick":10', '"tick":99') });
    await settle();
    expect(last('importRejected')?.reason).toBe('checksum-mismatch');
    await play(1000);
    expect(tick()).toBe(10);
    expect(ready()).toHaveLength(1);
  });

  it('does not replace a world that could not be backed up', async () => {
    await start();
    await play(1000);
    storage.full = true;
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    await settle();
    expect(last('importRejected')?.reason).toBe('backup-failed');
    expect(ready()).toHaveLength(1);
  });
});

describe('sharing with other tabs', () => {
  it('stores the last moment when it hands over, then runs nothing', async () => {
    await start();
    await play(5000);
    const handedOver = lock.handlers?.onHandOver();
    clock += 5000;
    session.wake();
    await handedOver;
    lock.handlers?.onLost();
    expect(tick()).toBe(50);
    expect(new Simulation({ save: entries.get('backup-2') ?? '', content }).world.tick).toBe(50);
    expect(storage.closed).toBe(true);
  });

  it('hands over even if the last backup fails', async () => {
    await start();
    await play(1000);
    storage.full = true;
    await expect(lock.handlers?.onHandOver()).resolves.toBeUndefined();
  });

  it('runs and stores nothing once the game was taken from it', async () => {
    await start();
    lock.handlers?.onLost();
    const before = sent.length;
    await play(BACKUP_INTERVAL_MS * 2);
    session.receive({ type: 'play' });
    session.receive({ type: 'pageHidden' });
    session.receive({ type: 'exportSave' });
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    await settle();
    expect(sent).toHaveLength(before);
    expect(entries.size).toBe(1);
  });

  it('continues from what the other tab stored when it gets the game back', async () => {
    await start();
    lock.handlers?.onLost();
    entries.set('backup-9', OTHER_SAVE);
    lock.handlers?.onHeld();
    await settle();
    expect(ready().at(-1)).toMatchObject({ seed: 7, origin: 'backup' });
  });

  it('starts nothing if the game is taken while the database still opens', async () => {
    session.receive({ type: 'start', seed: SEED, population: 10 });
    lock.handlers?.onHeld();
    lock.handlers?.onLost();
    await settle();
    expect(ready()).toEqual([]);
    expect(entries.size).toBe(0);
    expect(storage.closed).toBe(true);
  });

  it('does not import into a tab that loses the game meanwhile', async () => {
    await start();
    await play(1000);
    session.receive({ type: 'importSave', save: OTHER_SAVE });
    lock.handlers?.onLost();
    await settle();
    expect(ready()).toHaveLength(1);
    expect([...entries.values()].map(worldSeed)).not.toContain(7);
  });
});
