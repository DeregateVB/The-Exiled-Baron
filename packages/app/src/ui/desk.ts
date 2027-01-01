import type { Command } from '@exiled-baron/sim';
import type { PersonSnapshot, Snapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';

const TICKER_LENGTH = 8;

export interface DeskActions {
  pause(): void;
  play(): void;
  command(command: Command): void;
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
  /** The activity cell of each person's row. */
  readonly #activityCells = new Map<number, HTMLElement>();
  #started = false;
  #paused = false;

  constructor(actions: DeskActions) {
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
  }

  showWorld(seed: number): void {
    find('#seed', HTMLElement).textContent = `World seed ${seed}`;
  }

  showSnapshot(snapshot: Snapshot, format: Formatter): void {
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
    this.#showPeople(snapshot.people, format);
  }

  addToTicker(text: string): void {
    const entry = document.createElement('li');
    entry.textContent = text;
    this.#ticker.prepend(entry);
    while (this.#ticker.childElementCount > TICKER_LENGTH) {
      this.#ticker.lastElementChild?.remove();
    }
  }

  showFailure(message: string): void {
    this.#toggle.disabled = true;
    this.#priority.disabled = true;
    this.#status.textContent = `The simulation stopped: ${message}. Reload the page to start a new world.`;
  }

  #showPeople(people: readonly PersonSnapshot[], format: Formatter): void {
    for (const { id, activityId } of people) {
      let cell = this.#activityCells.get(id);
      if (!cell) {
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = format.person(id);
        cell = document.createElement('td');
        const row = document.createElement('tr');
        row.append(name, cell);
        this.#people.append(row);
        this.#activityCells.set(id, cell);
      }
      setText(cell, format.activity(activityId));
    }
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

/** Leaves unchanged text alone, because snapshots arrive ten times per second. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

function find<T extends HTMLElement>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`The page has no ${selector}`);
  }
  return element;
}
