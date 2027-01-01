import type { ContentPack, DungeonDef, DungeonId } from '@exiled-baron/content';
import type { Command } from '@exiled-baron/sim';
import type { BountySnapshot, Snapshot } from '../protocol.ts';
import { find, setText } from './dom.ts';
import type { Formatter } from './format.ts';
import { bountyStatus } from './guild-text.ts';
import { coins } from './words.ts';

interface DungeonRow {
  readonly def: DungeonDef;
  readonly pressure: HTMLProgressElement;
  readonly pressureText: HTMLElement;
}

interface BountyRow {
  readonly entry: HTMLElement;
  readonly text: HTMLElement;
  readonly cancel: HTMLButtonElement;
}

/** Shows the treasury, dungeons and bounties. It only sends orders; the worker decides. */
export class GuildBoard {
  readonly #treasury = find('#treasury', HTMLElement);
  readonly #stock = find('#stock', HTMLElement);
  readonly #bounties = find('#bounties', HTMLElement);
  readonly #none = find('#bounties-none', HTMLElement);
  readonly #submit = find('#bounty-submit', HTMLButtonElement);
  readonly #dungeons: readonly DungeonRow[];
  readonly #rows = new Map<number, BountyRow>();
  readonly #send: (command: Command) => void;

  constructor(content: ContentPack, send: (command: Command) => void) {
    this.#send = send;
    const list = find('#dungeons', HTMLElement);
    this.#dungeons = content.dungeons.map((def) => addDungeon(list, def));
    const dungeon = find('#bounty-dungeon', HTMLSelectElement);
    dungeon.replaceChildren(...content.dungeons.map(({ id, label }) => new Option(label, id)));
    const reward = find('#bounty-reward', HTMLInputElement);
    const party = find('#bounty-party', HTMLSelectElement);
    // The browser only submits once the reward is a whole number in range.
    find('#bounty-form', HTMLFormElement).addEventListener('submit', (event) => {
      event.preventDefault();
      send({
        type: 'postBounty',
        dungeonId: dungeon.value as DungeonId,
        reward: reward.valueAsNumber,
        minPartySize: Number(party.value),
      });
    });
  }

  /** For a world that starts, possibly in place of another. */
  clear(): void {
    this.#bounties.replaceChildren();
    this.#rows.clear();
  }

  /** Without a running world there is nobody to give orders to. */
  disable(): void {
    this.#submit.disabled = true;
    for (const { cancel } of this.#rows.values()) {
      cancel.disabled = true;
    }
  }

  show({ treasury, stock, dungeonPressure, bounties }: Snapshot, format: Formatter): void {
    this.#submit.disabled = false;
    setText(this.#treasury, coins(treasury));
    setText(this.#stock, format.goods(stock) || 'nothing');
    for (const { def, pressure, pressureText } of this.#dungeons) {
      const level = dungeonPressure[def.id] ?? 0;
      if (pressure.value !== level) {
        pressure.value = level;
      }
      setText(pressureText, `Pressure ${level} of ${def.maxPressure}`);
    }
    for (const [id, { entry }] of this.#rows) {
      if (!bounties.some((bounty) => bounty.id === id)) {
        entry.remove();
        this.#rows.delete(id);
      }
    }
    for (const bounty of bounties) {
      const { text, cancel } = this.#rows.get(bounty.id) ?? this.#addBounty(bounty);
      setText(text, bountyStatus(bounty, format));
      cancel.disabled = bounty.expedition !== null;
    }
    this.#none.hidden = bounties.length > 0;
  }

  #addBounty({ id }: BountySnapshot): BountyRow {
    const entry = document.createElement('li');
    const text = document.createElement('span');
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    cancel.ariaLabel = `Cancel bounty ${id}`;
    cancel.addEventListener('click', () => {
      this.#send({ type: 'cancelBounty', bountyId: id });
    });
    entry.append(text, ' ', cancel);
    this.#bounties.append(entry);
    const row = { entry, text, cancel };
    this.#rows.set(id, row);
    return row;
  }
}

function addDungeon(list: HTMLElement, def: DungeonDef): DungeonRow {
  const entry = document.createElement('li');
  const pressure = document.createElement('progress');
  pressure.max = def.maxPressure;
  pressure.ariaLabel = `Pressure of ${def.label}`;
  const pressureText = document.createElement('span');
  entry.append(`${def.label}, danger ${def.dangerRating}`, pressure, pressureText);
  list.append(entry);
  return { def, pressure, pressureText };
}
