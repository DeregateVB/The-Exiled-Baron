import type { Request, Response } from '../protocol.ts';

export interface SimClientHandlers {
  onResponse(response: Response): void;
  /** The worker could not load or threw an error. It is stopped and will not respond again. */
  onFailure(message: string): void;
}

/** The page's only connection to the simulation. */
export class SimClient {
  readonly #worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), {
    type: 'module',
  });

  constructor({ onResponse, onFailure }: SimClientHandlers) {
    this.#worker.addEventListener('message', ({ data }: MessageEvent<Response>) => {
      onResponse(data);
    });
    this.#worker.addEventListener('error', (event) => {
      // A half-finished tick must not be continued.
      this.#worker.terminate();
      onFailure(event.message || 'the worker could not be loaded');
    });
  }

  send(request: Request): void {
    this.#worker.postMessage(request);
  }
}
