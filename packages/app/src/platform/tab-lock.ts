/** How long a tab that is asked to hand over may take before the game is taken from it. */
export const HAND_OVER_MS = 2000;

/** A reloaded page may find its former self still closing, which is not worth reporting. */
export const WAITING_NOTICE_MS = 500;

const HAND_OVER = 'hand-over';

export interface TabLockHandlers {
  /** Another tab has the game. This one gets it as soon as the other closes or crashes. */
  onWaiting(): void;
  onHeld(): void;
  /** Another tab wants the game. The lock is given up once this settles. */
  onHandOver(): Promise<void>;
  /** The lock is gone. Waiting for it starts again by itself. */
  onLost(): void;
  /** The browser refuses locks here, so nothing else will be called. */
  onUnavailable(error: unknown): void;
}

export interface TabLock {
  start(handlers: TabLockHandlers): void;
  /** Gets the game from the tab that has it, even if that tab no longer answers. */
  takeOver(): void;
}

/**
 * Lets one tab at a time run the game. The browser owns the lock and frees it when a
 * tab closes or crashes, so no expiry times are needed. A tab that still exists but
 * hangs or is frozen keeps it, and for that case takeOver() ends up stealing it.
 */
export class WebTabLock implements TabLock {
  readonly #name: string;
  readonly #locks: Pick<LockManager, 'request'>;
  readonly #channel: BroadcastChannel;
  #handlers: TabLockHandlers | null = null;
  /** Gives the lock up. Null while this tab does not have it. */
  #release: (() => void) | null = null;
  /** Leaves the queue for the lock. */
  #queued: AbortController | null = null;
  #stealTimer: ReturnType<typeof setTimeout> | undefined;
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(name: string, locks: Pick<LockManager, 'request'> = navigator.locks) {
    this.#name = name;
    this.#locks = locks;
    this.#channel = new BroadcastChannel(name);
  }

  start(handlers: TabLockHandlers): void {
    this.#handlers = handlers;
    this.#channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (data === HAND_OVER) {
        void this.#handOver();
      }
    };
    this.#noticeTimer = setTimeout(() => {
      handlers.onWaiting();
    }, WAITING_NOTICE_MS);
    this.#queue();
  }

  takeOver(): void {
    if (this.#release || this.#stealTimer !== undefined) {
      return;
    }
    this.#channel.postMessage(HAND_OVER);
    this.#stealTimer = setTimeout(() => {
      this.#stealTimer = undefined;
      this.#queued?.abort();
      void this.#request({ steal: true });
    }, HAND_OVER_MS);
  }

  async #handOver(): Promise<void> {
    const release = this.#release;
    if (!release) {
      return;
    }
    try {
      await this.#handlers?.onHandOver();
    } finally {
      release();
    }
  }

  #queue(): void {
    this.#queued = new AbortController();
    void this.#request({ signal: this.#queued.signal });
  }

  /** Settles when this tab no longer has the lock, or left the queue. */
  async #request(options: LockOptions): Promise<void> {
    let held = false;
    try {
      await this.#locks.request(this.#name, options, () => {
        held = true;
        return this.#hold();
      });
    } catch (error) {
      if (!held) {
        if (!options.signal?.aborted) {
          clearTimeout(this.#noticeTimer);
          this.#handlers?.onUnavailable(error);
        }
        return;
      }
      // Stolen by another tab.
    }
    this.#release = null;
    this.#handlers?.onLost();
    this.#handlers?.onWaiting();
    this.#queue();
  }

  #hold(): Promise<void> {
    clearTimeout(this.#noticeTimer);
    clearTimeout(this.#stealTimer);
    this.#stealTimer = undefined;
    return new Promise((resolve) => {
      this.#release = resolve;
      this.#handlers?.onHeld();
    });
  }
}
