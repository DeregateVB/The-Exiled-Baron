import type { ActivityId, ContentPack } from '@exiled-baron/content';
import type { SimEvent } from '../protocol.ts';

/** Turns simulation data into the words on the desk. No DOM, so it can be tested anywhere. */
export interface Formatter {
  gameTime(tick: number): string;
  person(id: number): string;
  activity(id: ActivityId | null): string;
  event(event: TickerEvent): string;
}

export type TickerEvent = Exclude<SimEvent, { type: 'ready' }>;

export function createFormatter(content: ContentPack, ticksPerSecond: number): Formatter {
  const labels = new Map(content.activities.map(({ id, label }) => [id, label]));

  const formatter: Formatter = {
    gameTime(tick) {
      const total = Math.floor(tick / ticksPerSecond);
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor(total / 60) % 60;
      const seconds = String(total % 60).padStart(2, '0');
      return hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`;
    },
    // People have no names yet.
    person: (id) => `Person ${id}`,
    activity: (id) => (id === null ? 'Arriving' : (labels.get(id) ?? id)),
    event(event) {
      switch (event.type) {
        case 'activityChanged': {
          const change = `${formatter.activity(event.to)} (was ${formatter.activity(event.from)})`;
          return `${formatter.gameTime(event.tick)} ${formatter.person(event.personId)}: ${change}`;
        }
        case 'commandApplied':
          return `${formatter.gameTime(event.tick)} Work priority is now ${event.command.value}`;
        case 'commandRejected':
          return `Order refused: ${event.reason}`;
      }
    },
  };
  return formatter;
}
