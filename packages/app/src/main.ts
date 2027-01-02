import { content } from '@exiled-baron/content';
import { requestPersistentStorage } from './platform/persistent-storage.ts';
import type { BlockedReason, History, Response } from './protocol.ts';
import { type ChronicleText, createChronicleText } from './ui/chronicle-text.ts';
import { Desk } from './ui/desk.ts';
import { downloadText } from './ui/download.ts';
import {
  blocked,
  createFormatter,
  type Formatter,
  importRejected,
  persistence,
  worldStarted,
} from './ui/format.ts';
import { createInspectorText } from './ui/inspector-text.ts';
import { SimClient } from './ui/sim-client.ts';
import './ui/desk.css';

/** The whole starting cast. */
const POPULATION = content.cast.length;

let format: Formatter | null = null;
let inspectorText: ReturnType<typeof createInspectorText> | null = null;
let chronicleText: ChronicleText | null = null;
let history: History | null = null;
/** It waits for the snapshot that follows it. */
let isHistoryNew = false;
/** Of everyone in the latest snapshot and the archive. */
let names: ReadonlyMap<number, string | null> = new Map();
let worldSeed = 0;
let canSave = true;

const client = new SimClient({
  onResponse: show,
  onFailure: (message) => {
    desk.showFailure(message);
  },
});
const desk = new Desk(content, {
  pause: () => {
    client.send({ type: 'pause' });
  },
  play: () => {
    client.send({ type: 'play' });
  },
  command: (command) => {
    client.send({ type: 'command', command });
  },
  inspect: (personId) => {
    client.send({ type: 'inspect', personId });
  },
  exportSave: () => {
    client.send({ type: 'exportSave' });
  },
  importSave: (file) => {
    void importFile(file);
  },
});

// Used only if the browser holds no backup to continue from.
const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
client.send({ type: 'start', seed, population: POPULATION });

// Saves when the player switches away. A tab that closes or reloads while visible usually ends
// before its worker has saved, so that falls back to the last regular backup.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    client.send({ type: 'pageHidden' });
  }
});

// On the first click rather than on load, because some browsers ask the player.
document.addEventListener(
  'click',
  () => {
    void requestPersistentStorage().then((result) => {
      if (canSave) {
        desk.showPersistence(persistence(result));
      }
    });
  },
  { once: true },
);

async function importFile(file: File): Promise<void> {
  let save: string;
  try {
    save = await file.text();
  } catch {
    desk.showNotice('The file could not be read.');
    return;
  }
  client.send({ type: 'importSave', save });
}

function show(response: Response): void {
  if (response.type === 'event' && response.event.type === 'ready') {
    const { ticksPerSecond, origin, skipped } = response.event;
    names = new Map();
    format = createFormatter(content, ticksPerSecond, (id) => names.get(id) ?? null);
    inspectorText = createInspectorText(content, format);
    chronicleText = createChronicleText(content, format);
    history = null;
    worldSeed = response.event.seed;
    desk.showWorld(worldSeed, worldStarted(origin, skipped));
    return;
  }
  if (response.type === 'blocked') {
    showBlocked(response.reason);
    return;
  }
  if (response.type === 'importRejected') {
    desk.showNotice(importRejected(response.reason));
    return;
  }
  if (!format || !inspectorText || !chronicleText) {
    return;
  }
  if (response.type === 'history') {
    history = response.history;
    isHistoryNew = true;
  } else if (response.type === 'snapshot') {
    const { snapshot } = response;
    names = new Map([...(history?.archive ?? []), ...snapshot.people].map(({ id, name }) => [id, name]));
    // Only now are all names known.
    if (history && isHistoryNew) {
      isHistoryNew = false;
      desk.showHistory(history, chronicleText);
    }
    const { inspected } = snapshot;
    const person = snapshot.people.find(({ id }) => id === inspected?.id);
    desk.showSnapshot(
      snapshot,
      format,
      inspected && person ? inspectorText(inspected, person) : null,
    );
  } else if (response.type === 'saving') {
    canSave = response.status.state !== 'unavailable';
    desk.showSaving(format.saving(response.status));
  } else if (response.type === 'saveExported') {
    downloadText(`exiled-baron-${worldSeed}-${response.tick}.json`, response.save);
  } else if (response.type === 'event' && response.event.type !== 'ready') {
    const isImportant = ['expedition', 'economy', 'district'].includes(response.event.type);
    desk.addToTicker(format.event(response.event), isImportant);
  }
}

function showBlocked(reason: BlockedReason): void {
  const { text, action } = blocked(reason);
  const openElsewhere = reason.type === 'openElsewhere';
  desk.showBlocked(text, action, !openElsewhere, () => {
    client.send({ type: openElsewhere ? 'takeOver' : 'startNewWorld' });
  });
}
