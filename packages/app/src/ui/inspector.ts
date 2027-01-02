import { find, setLines, setText } from './dom.ts';
import type { InspectorText } from './inspector-text.ts';

/** Draws one person in detail. It only shows text; the orders are in `office-controls.ts`. */
export class Inspector {
  readonly #hint = find('#inspector-hint', HTMLElement);
  readonly #person = find('#inspector-person', HTMLElement);
  readonly #name = find('#inspector-name', HTMLElement);
  readonly #activity = find('#inspector-activity', HTMLElement);
  readonly #rank = find('#inspector-rank', HTMLElement);
  readonly #level = find('#inspector-level', HTMLElement);
  readonly #experience = find('#inspector-experience', HTMLProgressElement);
  readonly #stats = find('#inspector-stats', HTMLElement);
  readonly #lists = (
    ['abilities', 'skills', 'gifts', 'reasons', 'refusal', 'crafting', 'needs', 'character', 'office', 'relationships', 'memories'] as const
  ).map((name) => ({ name, list: find(`#inspector-${name}`, HTMLElement) }));

  readonly #refusalTitle = find('#inspector-refusal-title', HTMLElement);

  readonly #craftingTitle = find('#inspector-crafting-title', HTMLElement);

  /** Null shows the hint instead. */
  show(text: InspectorText | null): void {
    this.#hint.hidden = text !== null;
    this.#person.hidden = text === null;
    if (!text) {
      return;
    }
    setText(this.#name, text.name);
    setText(this.#activity, text.activity);
    setText(this.#rank, text.rank);
    setText(this.#level, text.level);
    this.#experience.value = text.experience;
    setText(this.#stats, text.stats);
    this.#refusalTitle.hidden = text.refusal.length === 0;
    this.#craftingTitle.hidden = text.crafting.length === 0;
    for (const { name, list } of this.#lists) {
      setLines(list, text[name]);
    }
  }
}
