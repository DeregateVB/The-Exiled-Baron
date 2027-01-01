import { content } from '@exiled-baron/content';
import type { Response } from './protocol.ts';
import { Desk } from './ui/desk.ts';
import { createFormatter, type Formatter } from './ui/format.ts';
import { SimClient } from './ui/sim-client.ts';
import './ui/desk.css';

/** Placeholder until the starting scenario is decided. */
const POPULATION = 10;

let format: Formatter | null = null;

const client = new SimClient({
  onResponse: show,
  onFailure: (message) => {
    desk.showFailure(message);
  },
});
const desk = new Desk({
  pause: () => {
    client.send({ type: 'pause' });
  },
  play: () => {
    client.send({ type: 'play' });
  },
  command: (command) => {
    client.send({ type: 'command', command });
  },
});

// Nothing is saved in the browser yet, so every visit starts a new world.
const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
client.send({ type: 'start', seed, population: POPULATION });

function show(response: Response): void {
  if (response.type === 'event' && response.event.type === 'ready') {
    format = createFormatter(content, response.event.ticksPerSecond);
    desk.showWorld(response.event.seed);
    return;
  }
  if (!format) {
    return;
  }
  if (response.type === 'snapshot') {
    desk.showSnapshot(response.snapshot, format);
  } else if (response.type === 'event' && response.event.type !== 'ready') {
    desk.addToTicker(format.event(response.event));
  }
}
