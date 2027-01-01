import type { ContentPack } from '@exiled-baron/content';
import { BackupRotation, SaveError, Simulation, type SkippedBackup } from '@exiled-baron/sim';
import type { OwnedStorage } from '../platform/indexeddb-storage.ts';
import type { TabLock } from '../platform/tab-lock.ts';
import type { Request, Response, WorldOrigin } from '../protocol.ts';
import { BackupKeeper, messageOf } from './backup-keeper.ts';
import { SimHost } from './sim-host.ts';

export interface GameSessionOptions {
  readonly content: ContentPack;
  /** Milliseconds from a clock that never runs backwards, such as performance.now(). */
  readonly now: () => number;
  readonly send: (response: Response) => void;
  /** Null where the browser has no locks. Then nothing is saved, because tabs could not be told apart. */
  readonly lock: TabLock | null;
  readonly openStorage: () => Promise<OwnedStorage>;
}

/** Decides which world runs in this tab, if any, and keeps it backed up. */
export class GameSession {
  readonly #options: GameSessionOptions;
  readonly #host: SimHost;
  #newWorld: { readonly seed: number; readonly population: number } | null = null;
  /** Changes whenever the lock is gained or given up, so that work begun before can tell and stop. */
  #turn = 0;
  #phase: 'starting' | 'blocked' | 'running' | 'stopped' = 'stopped';
  #storage: OwnedStorage | null = null;
  #rotation: BackupRotation | null = null;
  #keeper: BackupKeeper | null = null;

  constructor(options: GameSessionOptions) {
    this.#options = options;
    this.#host = new SimHost(options);
  }

  receive(request: Request): void {
    switch (request.type) {
      case 'start':
        this.#start(request.seed, request.population);
        break;
      case 'takeOver':
        this.#options.lock?.takeOver();
        break;
      case 'startNewWorld':
        if (this.#phase === 'blocked') {
          this.#runNewWorld();
        }
        break;
      case 'importSave':
        void this.#import(request.save);
        break;
      case 'pageHidden':
        this.#keeper?.pageHidden();
        break;
      default:
        // The page may have sent this just before it learned that the world is gone.
        if (this.#phase === 'running') {
          this.#host.receive(request);
        }
    }
  }

  wake(): void {
    this.#host.wake();
    this.#keeper?.wake();
  }

  #start(seed: number, population: number): void {
    if (this.#newWorld) {
      throw new Error('The session has already started');
    }
    this.#newWorld = { seed, population };
    const { lock } = this.#options;
    if (!lock) {
      this.#runUnsaved('this page needs HTTPS or localhost to save');
      return;
    }
    lock.start({
      onWaiting: () => {
        this.#options.send({ type: 'blocked', reason: { type: 'openElsewhere' } });
      },
      onHeld: () => {
        void this.#open();
      },
      onHandOver: async () => {
        // Stop first, so that the backup holds everything the player saw.
        this.#turn += 1;
        this.#host.stop();
        this.#phase = 'stopped';
        await this.#keeper?.backUp();
      },
      onLost: () => {
        this.#close();
      },
      onUnavailable: (error) => {
        this.#runUnsaved(messageOf(error));
      },
    });
  }

  async #open(): Promise<void> {
    const turn = ++this.#turn;
    this.#phase = 'starting';
    let storage: OwnedStorage | null = null;
    try {
      storage = await this.#options.openStorage();
      const rotation = new BackupRotation(storage);
      const { save, skipped } = await rotation.readNewest();
      if (turn !== this.#turn) {
        storage.close();
        return;
      }
      this.#storage = storage;
      this.#rotation = rotation;
      if (save !== null) {
        this.#run(new Simulation({ save, content: this.#options.content }), 'backup', skipped);
      } else if (skipped.length > 0) {
        this.#phase = 'blocked';
        this.#options.send({ type: 'blocked', reason: { type: 'noLoadableBackup', skipped } });
      } else {
        this.#runNewWorld();
      }
    } catch (error) {
      storage?.close();
      if (turn === this.#turn) {
        this.#runUnsaved(messageOf(error));
      }
    }
  }

  #close(): void {
    this.#turn += 1;
    this.#phase = 'stopped';
    this.#host.stop();
    this.#keeper = null;
    this.#rotation = null;
    this.#storage?.close();
    this.#storage = null;
  }

  /** Backups that could not be reached may still be fine, so they are left alone. */
  #runUnsaved(message: string): void {
    this.#rotation = null;
    this.#runNewWorld();
    this.#options.send({ type: 'saving', status: { state: 'unavailable', message } });
  }

  #runNewWorld(): void {
    if (!this.#newWorld) {
      throw new Error('The session has not started');
    }
    this.#run(new Simulation({ ...this.#newWorld, content: this.#options.content }), 'new');
  }

  #run(simulation: Simulation, origin: WorldOrigin, skipped: readonly SkippedBackup[] = []): void {
    this.#phase = 'running';
    this.#host.run(simulation, origin, skipped);
    const turn = this.#turn;
    this.#keeper =
      this.#rotation &&
      new BackupKeeper({
        rotation: this.#rotation,
        simulation,
        now: this.#options.now,
        report: (status) => {
          if (turn === this.#turn) {
            this.#options.send({ type: 'saving', status });
          }
        },
      });
    if (origin === 'backup') {
      this.#keeper?.markSaved();
    } else {
      void this.#keeper?.backUp();
    }
  }

  async #import(save: string): Promise<void> {
    const turn = this.#turn;
    if (this.#phase !== 'running' && this.#phase !== 'blocked') {
      return;
    }
    let simulation: Simulation;
    try {
      simulation = new Simulation({ save, content: this.#options.content });
    } catch (error) {
      if (!(error instanceof SaveError)) {
        throw error;
      }
      this.#options.send({ type: 'importRejected', reason: error.reason });
      return;
    }
    if (this.#keeper && !(await this.#keeper.backUp())) {
      if (turn === this.#turn) {
        this.#options.send({ type: 'importRejected', reason: 'backup-failed' });
      }
      return;
    }
    if (turn === this.#turn) {
      this.#run(simulation, 'import');
    }
  }
}
