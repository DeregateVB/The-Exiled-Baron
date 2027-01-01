import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HAND_OVER_MS,
  type TabLockHandlers,
  WAITING_NOTICE_MS,
  WebTabLock,
} from '../src/platform/tab-lock.ts';

/** The parts of the browser's lock manager that the game uses, for one lock name. */
class FakeLocks {
  #holder: { steal: () => void } | null = null;
  #queue: (() => void)[] = [];

  request = ((_name: string, options: LockOptions, callback: () => Promise<void>) =>
    new Promise<void>((resolve, reject) => {
      const grant = (): void => {
        const holder = {
          steal: () => {
            reject(new DOMException('Stolen', 'AbortError'));
          },
        };
        this.#holder = holder;
        void callback().then(() => {
          if (this.#holder === holder) {
            this.#holder = null;
            this.#queue.shift()?.();
          }
          resolve();
        });
      };
      if (options.steal) {
        this.#holder?.steal();
        grant();
      } else if (this.#holder) {
        this.#queue.push(grant);
        options.signal?.addEventListener('abort', () => {
          this.#queue = this.#queue.filter((entry) => entry !== grant);
          reject(new DOMException('Left the queue', 'AbortError'));
        });
      } else {
        grant();
      }
    })) as LockManager['request'];

  /** What the browser does when the tab with the lock closes or crashes. */
  crashHolder(): void {
    this.#holder = null;
    this.#queue.shift()?.();
  }
}

/** Delivers at once, so that fake timers control all the time that passes. */
class FakeChannel {
  static all: FakeChannel[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor() {
    FakeChannel.all.push(this);
  }
  postMessage(data: unknown): void {
    for (const channel of FakeChannel.all) {
      if (channel !== this) {
        channel.onmessage?.({ data });
      }
    }
  }
}

let locks: FakeLocks;

beforeEach(() => {
  vi.useFakeTimers();
  FakeChannel.all = [];
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  locks = new FakeLocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function openTab(onHandOver: () => Promise<void> = async () => undefined) {
  const calls: string[] = [];
  const note = (name: string) => () => {
    calls.push(name);
  };
  const handlers: TabLockHandlers = {
    onWaiting: note('waiting'),
    onHeld: note('held'),
    onHandOver: () => {
      calls.push('handOver');
      return onHandOver();
    },
    onLost: note('lost'),
    onUnavailable: note('unavailable'),
  };
  const lock = new WebTabLock('test', locks);
  lock.start(handlers);
  return { lock, calls };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('one tab at a time', () => {
  it('gives the game to the first tab and makes the second wait', async () => {
    const first = openTab();
    const second = openTab();
    await pass(WAITING_NOTICE_MS);
    expect(first.calls).toEqual(['held']);
    expect(second.calls).toEqual(['waiting']);
  });

  it('continues in the waiting tab when the other one closes or crashes', async () => {
    openTab();
    const second = openTab();
    await pass(WAITING_NOTICE_MS);
    locks.crashHolder();
    await pass(0);
    expect(second.calls).toEqual(['waiting', 'held']);
  });

  it('does not mention a tab that is gone at once, as after a reload', async () => {
    openTab();
    const reloaded = openTab();
    await pass(WAITING_NOTICE_MS - 1);
    locks.crashHolder();
    await pass(WAITING_NOTICE_MS);
    expect(reloaded.calls).toEqual(['held']);
  });

  it('lets a working tab finish its backup before taking over', async () => {
    let finishBackup = (): void => undefined;
    const first = openTab(() => new Promise((resolve) => (finishBackup = resolve)));
    const second = openTab();
    await pass(WAITING_NOTICE_MS);
    second.lock.takeOver();
    await pass(HAND_OVER_MS / 2);
    expect(first.calls).toEqual(['held', 'handOver']);
    expect(second.calls).toEqual(['waiting']);
    finishBackup();
    await pass(HAND_OVER_MS * 2);
    expect(first.calls).toEqual(['held', 'handOver', 'lost', 'waiting']);
    expect(second.calls).toEqual(['waiting', 'held']);
  });

  it('takes the game from a tab that no longer answers', async () => {
    const hung = openTab(() => new Promise(() => undefined));
    const second = openTab();
    await pass(WAITING_NOTICE_MS);
    second.lock.takeOver();
    await pass(HAND_OVER_MS - 1);
    expect(second.calls).toEqual(['waiting']);
    await pass(1);
    expect(second.calls).toEqual(['waiting', 'held']);
    expect(hung.calls).toEqual(['held', 'handOver', 'lost', 'waiting']);
  });

  it('lets the first tab take the game back', async () => {
    const first = openTab();
    const second = openTab();
    await pass(WAITING_NOTICE_MS);
    second.lock.takeOver();
    await pass(0);
    first.lock.takeOver();
    await pass(HAND_OVER_MS * 2);
    expect(first.calls.at(-1)).toBe('held');
    expect(second.calls.at(-1)).toBe('waiting');
  });

  it('reports a browser that refuses locks', async () => {
    locks.request = () => Promise.reject(new DOMException('No locks here', 'SecurityError'));
    const tab = openTab();
    await pass(WAITING_NOTICE_MS);
    expect(tab.calls).toEqual(['unavailable']);
  });
});
