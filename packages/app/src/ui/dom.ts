export function find<T extends HTMLElement>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) {
    throw new Error(`The page has no ${selector}`);
  }
  return element;
}

/** Leaves unchanged text alone, because snapshots arrive ten times per second. */
export function setText(element: Element, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

/** Shows one list entry per line, changing only what differs. */
export function setLines(list: HTMLElement, lines: readonly string[]): void {
  while (list.childElementCount > lines.length) {
    list.lastElementChild?.remove();
  }
  lines.forEach((line, index) => {
    const entry = list.children[index] ?? list.appendChild(document.createElement('li'));
    setText(entry, line);
  });
}

/** Values and labels of a choice. Keeps what is chosen, and leaves an open list alone if nothing changed. */
export function setOptions(select: HTMLSelectElement, entries: readonly (readonly [string, string])[]): void {
  const isSame =
    select.options.length === entries.length &&
    entries.every(([value, label], index) => {
      const option = select.options[index];
      return option?.value === value && option.text === label;
    });
  if (isSame) {
    return;
  }
  const chosen = select.value;
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  if (entries.some(([value]) => value === chosen)) {
    select.value = chosen;
  }
}
