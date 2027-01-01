import type { SaveStorage } from '@exiled-baron/sim';

const BACKUPS = 'backups';
const META = 'meta';
const OWNER = 'owner';

/** Save storage that whoever opened it last owns. */
export interface OwnedStorage extends SaveStorage {
  close(): void;
}

/**
 * Keeps save text in an IndexedDB database. Opening it takes ownership: from then
 * on, earlier owners can no longer change anything. So a tab that was frozen while
 * another took over the game cannot write over the newer game when it wakes up.
 */
export class IndexedDbStorage implements OwnedStorage {
  readonly #database: IDBDatabase;
  readonly #token: string;

  private constructor(database: IDBDatabase, token: string) {
    this.#database = database;
    this.#token = token;
  }

  static async open(name: string): Promise<IndexedDbStorage> {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(BACKUPS);
      request.result.createObjectStore(META);
    };
    const database = await result(request);
    // Lets a newer version of the game upgrade the database, or the player clear it.
    database.onversionchange = () => {
      database.close();
    };
    const storage = new IndexedDbStorage(database, crypto.randomUUID());
    await storage.#claim();
    return storage;
  }

  async list(): Promise<string[]> {
    const keys = await result(this.#read().getAllKeys());
    return keys.filter((key) => typeof key === 'string');
  }

  async read(key: string): Promise<string | null> {
    const text: unknown = await result(this.#read().get(key));
    return typeof text === 'string' ? text : null;
  }

  write(key: string, text: string): Promise<void> {
    return this.#change((backups) => backups.put(text, key));
  }

  remove(key: string): Promise<void> {
    return this.#change((backups) => backups.delete(key));
  }

  close(): void {
    this.#database.close();
  }

  #read(): IDBObjectStore {
    return this.#database.transaction(BACKUPS, 'readonly').objectStore(BACKUPS);
  }

  #claim(): Promise<void> {
    const transaction = this.#database.transaction(META, 'readwrite', { durability: 'strict' });
    transaction.objectStore(META).put(this.#token, OWNER);
    return finished(transaction);
  }

  /** Checks the owner and makes the change in one transaction, so nobody can take over in between. */
  async #change(change: (backups: IDBObjectStore) => void): Promise<void> {
    // Strict: reported as written only once it is on disk, because the oldest backup goes next.
    const transaction = this.#database.transaction([BACKUPS, META], 'readwrite', {
      durability: 'strict',
    });
    let owned = true;
    const owner = transaction.objectStore(META).get(OWNER);
    owner.onsuccess = () => {
      owned = owner.result === this.#token;
      if (owned) {
        change(transaction.objectStore(BACKUPS));
      } else {
        transaction.abort();
      }
    };
    try {
      await finished(transaction);
    } catch (error) {
      throw owned ? error : new Error('Another tab has taken over the game');
    }
  }
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('The browser database failed'));
    };
  });
}

/** A request can succeed and its transaction still fail, for example when the disk is full. */
function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve();
    };
    transaction.onabort = () => {
      reject(transaction.error ?? new Error('The browser database gave up the change'));
    };
  });
}
