import { content } from '@exiled-baron/content';
import { IndexedDbStorage } from '../platform/indexeddb-storage.ts';
import { WebTabLock } from '../platform/tab-lock.ts';
import type { Request, Response } from '../protocol.ts';
import { GameSession } from './game-session.ts';

/** Twice per tick, so ticks come out evenly although browser timers are not exact. */
const WAKE_INTERVAL_MS = 50;
/** Names the database and the lock. Changing it would leave every player's backups behind. */
const STORAGE_NAME = 'exiled-baron';

declare const self: DedicatedWorkerGlobalScope;

const session = new GameSession({
  content,
  now: () => performance.now(),
  send: (response: Response) => {
    self.postMessage(response);
  },
  // Browsers leave locks out on pages that are not served over HTTPS or from localhost.
  lock: 'locks' in navigator ? new WebTabLock(STORAGE_NAME) : null,
  openStorage: () => IndexedDbStorage.open(STORAGE_NAME),
});

self.addEventListener('message', ({ data }: MessageEvent<Request>) => {
  session.receive(data);
});
// A promise that fails unnoticed must stop the game like any other error.
self.addEventListener('unhandledrejection', ({ reason }) => {
  throw reason;
});
setInterval(() => {
  session.wake();
}, WAKE_INTERVAL_MS);
