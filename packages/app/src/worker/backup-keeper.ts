import type { BackupRotation, Simulation } from '@exiled-baron/sim';
import type { SavingStatus } from '../protocol.ts';

/** While the game runs. With 5 backups this reaches back about 10 minutes. */
export const BACKUP_INTERVAL_MS = 120_000;
/** Hiding the tab backs up too, but switching tabs often must not push out older backups. */
export const HIDDEN_BACKUP_MIN_MS = 30_000;

export interface BackupKeeperOptions {
  readonly rotation: BackupRotation;
  readonly simulation: Simulation;
  readonly now: () => number;
  readonly report: (status: SavingStatus) => void;
}

/** Decides when one world is backed up. The rotation decides what is kept. */
export class BackupKeeper {
  readonly #options: BackupKeeperOptions;
  #lastMs: number;
  /** The text last written or being written, so an unchanged world is not stored twice. */
  #lastSave: string | null = null;
  #lastWrite: Promise<boolean> = Promise.resolve(true);

  constructor(options: BackupKeeperOptions) {
    this.#options = options;
    this.#lastMs = options.now();
  }

  /** Call often. */
  wake(): void {
    this.#backUpAfter(BACKUP_INTERVAL_MS);
  }

  /** Best effort: if the page is closing, the browser usually ends the worker before this is written. */
  pageHidden(): void {
    this.#backUpAfter(HIDDEN_BACKUP_MIN_MS);
  }

  /** The world is already stored as it is now, because it was loaded from there. */
  markSaved(): void {
    const { simulation, report } = this.#options;
    this.#lastSave = simulation.exportSave();
    report({ state: 'saved', tick: simulation.world.tick });
  }

  /** Resolves to whether the world is stored as it was at the call. Never rejects. */
  backUp(): Promise<boolean> {
    const { simulation, now } = this.#options;
    const save = simulation.exportSave();
    this.#lastMs = now();
    if (save !== this.#lastSave) {
      this.#lastSave = save;
      this.#lastWrite = this.#write(save, simulation.world.tick);
    }
    return this.#lastWrite;
  }

  #backUpAfter(ms: number): void {
    if (this.#options.now() - this.#lastMs >= ms) {
      void this.backUp();
    }
  }

  async #write(save: string, tick: number): Promise<boolean> {
    try {
      await this.#options.rotation.write(save);
    } catch (error) {
      // Forgotten, so the next attempt writes even if nothing changed since.
      this.#lastSave = null;
      this.#options.report({ state: 'failed', message: messageOf(error) });
      return false;
    }
    this.#options.report({ state: 'saved', tick });
    return true;
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}
