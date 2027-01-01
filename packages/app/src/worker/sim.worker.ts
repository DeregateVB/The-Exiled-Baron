import { content } from '@exiled-baron/content';
import type { Request, Response } from '../protocol.ts';
import { SimHost } from './sim-host.ts';

/** Twice per tick, so ticks come out evenly although browser timers are not exact. */
const WAKE_INTERVAL_MS = 50;

declare const self: DedicatedWorkerGlobalScope;

const host = new SimHost({
  content,
  now: () => performance.now(),
  send: (response: Response) => {
    self.postMessage(response);
  },
});

self.addEventListener('message', ({ data }: MessageEvent<Request>) => {
  host.receive(data);
});
setInterval(() => {
  host.wake();
}, WAKE_INTERVAL_MS);
