import type { ContentPack } from '@exiled-baron/content';
import type { Command } from '@exiled-baron/sim';
import type { History, PersonSnapshot, Snapshot } from '../protocol.ts';
import { ChronicleBoard } from './chronicle-board.ts';
import type { ChronicleText } from './chronicle-text.ts';
import { DistrictBoard } from './district-board.ts';
import { find, setText } from './dom.ts';
import type { Formatter } from './format.ts';
import { GuildBoard } from './guild-board.ts';
import { Inspector } from './inspector.ts';
import type { InspectorText } from './inspector-text.ts';
import { MarketBoard } from './market-board.ts';
import { OfficeControls } from './office-controls.ts';

const TICKER_LENGTH = 8;
/** Of these, as many as stay when everyday news would push them out. */
const TICKER_IMPORTANT = 4;

export interface DeskActions {
  pause(): void;
  play(): void;
  command(command: Command): void;
  inspect(personId: number): void;
  exportSave(): void;
  importSave(file: File): void;
}

/** The parts of a person's row that change. */
interface PersonRow {
  readonly row: HTMLElement;
  readonly name: HTMLButtonElement;
  readonly job: HTMLElement;
  readonly activity: HTMLElement;
}

/** The Alpha Desk: draws snapshots and passes the player's actions on. Holds no game state. */
export class Desk {
  readonly #toggle = find('#toggle', HTMLButtonElement);
  readonly #time = find('#time', HTMLElement);
  readonly #status = find('#status', HTMLElement);
  readonly #priority = find('#priority', HTMLInputElement);
  readonly #priorityChosen = find('#priority-chosen', HTMLElement);
  readonly #priorityInForce = find('#priority-in-force', HTMLElement);
  readonly #ticker = find('#ticker', HTMLElement);
  readonly #people = find('#people', HTMLElement);
  readonly #blocked = find('#blocked', HTMLElement);
  readonly #blockedAction = find('#blocked-action', HTMLButtonElement);
  readonly #notice = find('#notice', HTMLElement);
  readonly #export = find('#export', HTMLButtonElement);
  readonly #import = find('#import', HTMLButtonElement);
  readonly #inspector = new Inspector();
  readonly #office: OfficeControls;
  readonly #guild: GuildBoard;
  readonly #market: MarketBoard;
  readonly #districts: DistrictBoard;
  readonly #chronicle = new ChronicleBoard();
  readonly #actions: DeskActions;
  readonly #rows = new Map<number, PersonRow>();
  #started = false;
  #paused = false;

  constructor(content: ContentPack, actions: DeskActions) {
    this.#actions = actions;
    this.#office = new OfficeControls(content, actions.command);
    this.#guild = new GuildBoard(content, actions.command);
    this.#market = new MarketBoard(content);
    this.#districts = new DistrictBoard(content, actions.command);
    this.#toggle.addEventListener('click', () => {
      if (this.#paused) {
        actions.play();
      } else {
        actions.pause();
      }
    });
    this.#priority.addEventListener('input', () => {
      setText(this.#priorityChosen, this.#priority.value);
    });
    this.#priority.addEventListener('change', () => {
      actions.command({ type: 'setWorkPriority', value: this.#priority.valueAsNumber });
    });
    this.#export.addEventListener('click', () => {
      actions.exportSave();
    });
    const importFile = find('#import-file', HTMLInputElement);
    this.#import.addEventListener('click', () => {
      importFile.click();
    });
    importFile.addEventListener('change', () => {
      const [file] = importFile.files ?? [];
      // Cleared, so choosing the same file again counts as a change.
      importFile.value = '';
      if (file) {
        actions.importSave(file);
      }
    });
  }

  /** Clears the desk for a world that starts, possibly in place of another. */
  showWorld(seed: number, notice: string | null): void {
    find('#seed', HTMLElement).textContent = `World seed ${seed}`;
    this.#started = false;
    this.#people.replaceChildren();
    this.#rows.clear();
    this.#inspector.show(null);
    this.#office.show(null);
    this.#guild.clear();
    this.#districts.clear();
    this.#chronicle.clear();
    this.#ticker.replaceChildren();
    this.#blocked.hidden = true;
    this.#export.disabled = false;
    this.#import.disabled = false;
    this.showNotice(notice);
  }

  /** Shown instead of a running world until another one starts. */
  showBlocked(text: string, action: string, canImport: boolean, onAction: () => void): void {
    this.#disable();
    this.#import.disabled = !canImport;
    setText(this.#status, 'Not running here');
    this.showNotice(null);
    find('#blocked-text', HTMLElement).textContent = text;
    this.#blockedAction.textContent = action;
    this.#blockedAction.disabled = false;
    this.#blockedAction.onclick = () => {
      // Another tab may take a moment to hand over.
      this.#blockedAction.disabled = true;
      onAction();
    };
    this.#blocked.hidden = false;
  }

  showNotice(text: string | null): void {
    this.#notice.hidden = text === null;
    this.#notice.textContent = text;
  }

  showSaving(text: string): void {
    setText(find('#saving', HTMLElement), text);
  }

  showPersistence(text: string): void {
    setText(find('#persistence', HTMLElement), text);
  }

  /** `inspected` is the text for the person that the snapshot holds in detail. */
  showSnapshot(snapshot: Snapshot, format: Formatter, inspected: InspectorText | null): void {
    if (!this.#started) {
      this.#started = true;
      // From here on the slider belongs to the player, so later snapshots never move it.
      this.#toggle.disabled = false;
      this.#priority.disabled = false;
      this.#priority.valueAsNumber = snapshot.workPriority;
      setText(this.#priorityChosen, this.#priority.value);
    }
    this.#paused = snapshot.paused;
    setText(this.#toggle, snapshot.paused ? 'Play' : 'Pause');
    setText(this.#time, format.gameTime(snapshot.tick));
    setText(this.#status, statusText(snapshot));
    setText(this.#priorityInForce, String(snapshot.workPriority));
    this.#showPeople(snapshot.people, snapshot.inspected?.id ?? null, format);
    this.#inspector.show(inspected);
    const inspectedId = snapshot.inspected?.id;
    const alive = snapshot.people.find(({ id }) => id === inspectedId)?.alive;
    this.#office.show(snapshot.inspected, alive);
    this.#guild.show(snapshot, format);
    this.#market.show(snapshot, format);
    this.#districts.show(snapshot, format);
  }

  showHistory(history: History, text: ChronicleText): void {
    this.#chronicle.show(history, text);
  }

  /** Important news outlasts everyday news, which would otherwise push it out within seconds. */
  addToTicker(text: string, important = false): void {
    const entry = document.createElement('li');
    entry.textContent = text;
    entry.classList.toggle('important', important);
    this.#ticker.prepend(entry);
    while (this.#ticker.childElementCount > TICKER_LENGTH) {
      const kept = this.#ticker.querySelectorAll('.important').length <= TICKER_IMPORTANT;
      const everyday = this.#ticker.querySelectorAll('li:not(.important)');
      const oldest = kept ? everyday[everyday.length - 1] : this.#ticker.lastElementChild;
      oldest?.remove();
    }
  }

  showFailure(message: string): void {
    this.#disable();
    this.#blocked.hidden = true;
    this.#status.textContent = `The simulation stopped: ${message}. Reload the page to go on from the newest backup.`;
  }

  #disable(): void {
    for (const control of [this.#toggle, this.#priority, this.#export, this.#import]) {
      control.disabled = true;
    }
    this.#guild.disable();
    this.#districts.disable();
  }

  #showPeople(
    people: readonly PersonSnapshot[],
    inspectedId: number | null,
    format: Formatter,
  ): void {
    // Nobody comes back from the archive.
    const present = new Set(people.map(({ id }) => id));
    for (const [id, { row }] of this.#rows) {
      if (!present.has(id)) {
        row.remove();
        this.#rows.delete(id);
      }
    }
    for (const { id, alive, injured, activityId, jobId } of people) {
      let row = this.#rows.get(id);
      if (!row) {
        row = this.#addRow(id);
        this.#rows.set(id, row);
      }
      setText(row.name, format.person(id));
      setText(row.job, format.job(jobId));
      setText(
        row.activity,
        alive ? `${format.activity(activityId)}${injured ? ', injured' : ''}` : 'Dead',
      );
      const pressed = String(id === inspectedId);
      if (row.name.ariaPressed !== pressed) {
        row.name.ariaPressed = pressed;
      }
    }
  }

  #addRow(personId: number): PersonRow {
    const name = document.createElement('button');
    name.type = 'button';
    name.addEventListener('click', () => {
      this.#actions.inspect(personId);
    });
    const job = document.createElement('span');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.append(name, ' ', job);
    const activity = document.createElement('td');
    const row = document.createElement('tr');
    row.append(heading, activity);
    this.#people.append(row);
    return { row, name, job, activity };
  }
}

function statusText({ paused, pendingCommandCount: waiting }: Snapshot): string {
  if (!paused) {
    return 'Running';
  }
  if (waiting === 0) {
    return 'Paused';
  }
  return `Paused, ${waiting} ${waiting === 1 ? 'order takes' : 'orders take'} effect when you press Play`;
}
