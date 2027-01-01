import { find, setLines, setText } from './dom.ts';
import type { InspectorText } from './inspector-text.ts';

/** Draws one person in detail. It only shows text; the orders are in `office-controls.ts`. */
export class Inspector {
  readonly #hint = find('#inspector-hint', HTMLElement);
  readonly #person = find('#inspector-person', HTMLElement);
  readonly #name = find('#inspector-name', HTMLElement);
  readonly #activity = find('#inspector-activity', HTMLElement);
  readonly #lists = (
    ['reasons', 'needs', 'character', 'office', 'relationships', 'memories'] as const
  ).map((name) => ({ name, list: find(`#inspector-${name}`, HTMLElement) }));

  /** Null shows the hint instead. */
  show(text: InspectorText | null): void {
    this.#hint.hidden = text !== null;
    this.#person.hidden = text === null;
    if (!text) {
      return;
    }
    setText(this.#name, text.name);
    setText(this.#activity, text.activity);
    for (const { name, list } of this.#lists) {
      setLines(list, text[name]);
    }
  }
}
