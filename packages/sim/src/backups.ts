import { SaveError, type SaveErrorReason } from './save-error.ts';
import { decodeSave } from './save.ts';

/**
 * Where a host keeps save text, such as files or a browser database. The host
 * implements this; sim never touches a platform. Use one storage per game.
 */
export interface SaveStorage {
  /** All keys, in any order. */
  list(): Promise<readonly string[]>;
  /** The text, or null if the key does not exist. */
  read(key: string): Promise<string | null>;
  /** Must store the whole text or reject. */
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export interface SkippedBackup {
  readonly key: string;
  readonly reason: SaveErrorReason;
}

export interface NewestBackup {
  /** The newest loadable save, or null if there is none. */
  readonly save: string | null;
  /** Newer backups that could not be loaded, newest first. */
  readonly skipped: readonly SkippedBackup[];
}

interface Entry {
  readonly key: string;
  readonly number: number;
}

export const DEFAULT_BACKUP_COUNT = 5;
const BACKUP_KEY = /^backup-(\d+)$/;

/** Keeps the newest few saves. Ordered by a counter in the key, never by a clock. */
export class BackupRotation {
  readonly #storage: SaveStorage;
  readonly #keep: number;
  #lastWrite: Promise<unknown> = Promise.resolve();

  constructor(storage: SaveStorage, keep = DEFAULT_BACKUP_COUNT) {
    if (!Number.isSafeInteger(keep) || keep < 1) {
      throw new RangeError(`Backups to keep must be a positive integer, got ${keep}`);
    }
    this.#storage = storage;
    this.#keep = keep;
  }

  /** Adds a backup, then removes the oldest beyond the limit. Overlapping calls run in turn. */
  write(save: string): Promise<void> {
    const write = this.#lastWrite.then(() => this.#rotate(save));
    this.#lastWrite = write.catch(() => undefined);
    return write;
  }

  async readNewest(): Promise<NewestBackup> {
    const skipped: SkippedBackup[] = [];
    for (const { key } of await this.#newestFirst()) {
      const save = await this.#storage.read(key);
      if (save === null) {
        continue;
      }
      try {
        decodeSave(save);
        return { save, skipped };
      } catch (error) {
        if (!(error instanceof SaveError)) {
          throw error;
        }
        skipped.push({ key, reason: error.reason });
      }
    }
    return { save: null, skipped };
  }

  async #rotate(save: string): Promise<void> {
    // Unloadable text must never push out a good backup.
    decodeSave(save);
    const existing = await this.#newestFirst();
    await this.#storage.write(`backup-${(existing[0]?.number ?? 0) + 1}`, save);
    for (const { key } of existing.slice(this.#keep - 1)) {
      await this.#storage.remove(key);
    }
  }

  async #newestFirst(): Promise<Entry[]> {
    const entries: Entry[] = [];
    for (const key of await this.#storage.list()) {
      const number = Number(BACKUP_KEY.exec(key)?.[1] ?? Number.NaN);
      if (Number.isSafeInteger(number)) {
        entries.push({ key, number });
      }
    }
    return entries.sort((a, b) => b.number - a.number);
  }
}
