import type { History } from '../protocol.ts';
import { type ChronicleText, type Topic, TOPICS } from './chronicle-text.ts';
import { find, setLines } from './dom.ts';

/** Shows what is worth remembering, newest first, and those who are gone. */
export class ChronicleBoard {
  readonly #entries = find('#chronicle', HTMLElement);
  readonly #none = find('#chronicle-none', HTMLElement);
  readonly #departed = find('#departed', HTMLElement);
  readonly #departedTitle = find('#departed-title', HTMLElement);
  readonly #filters = [
    ...find('#chronicle-filters', HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
  ];
  /** Null shows everything. */
  #topic: Topic | null = null;
  #lines: readonly { readonly topic: Topic; readonly text: string }[] = [];

  constructor() {
    for (const filter of this.#filters) {
      filter.addEventListener('click', () => {
        this.#topic = (filter.value || null) as Topic | null;
        this.#draw();
      });
    }
    this.clear();
  }

  /** For a world that starts. The chosen filter stays. */
  clear(): void {
    this.#lines = [];
    this.#draw();
    this.#showDeparted([]);
  }

  show({ chronicle, archive }: History, text: ChronicleText): void {
    this.#lines = chronicle
      .map((entry) => ({ topic: TOPICS[entry.code], text: text.milestone(entry) }))
      .reverse();
    this.#draw();
    this.#showDeparted(archive.map(text.departed).reverse());
  }

  #draw(): void {
    for (const filter of this.#filters) {
      filter.ariaPressed = String((filter.value || null) === this.#topic);
    }
    const shown = this.#lines.filter(({ topic }) => this.#topic === null || topic === this.#topic);
    setLines(
      this.#entries,
      shown.map(({ text }) => text),
    );
    this.#none.hidden = shown.length > 0;
    this.#entries.hidden = shown.length === 0;
  }

  #showDeparted(lines: readonly string[]): void {
    setLines(this.#departed, lines);
    this.#departed.hidden = lines.length === 0;
    this.#departedTitle.hidden = lines.length === 0;
  }
}
