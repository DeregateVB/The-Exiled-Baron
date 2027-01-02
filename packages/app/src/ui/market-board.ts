import type { ContentPack, ItemDef } from '@exiled-baron/content';
import type { Snapshot } from '../protocol.ts';
import { find, setLines, setText } from './dom.ts';
import type { Formatter } from './format.ts';
import {
  caravanDeals,
  craftsInProgress,
  itemTitle,
  recipeLine,
  sparkline,
  trendWord,
} from './market-text.ts';

/** As many bars as fit next to the prices. With two samples per day, that is the last 6 days. */
const BARS_SHOWN = 12;

interface ItemRow {
  readonly def: ItemDef;
  readonly stock: HTMLElement;
  readonly price: HTMLElement;
  readonly bars: HTMLElement;
  readonly trend: HTMLElement;
}

/** Shows stock, prices, recipes and the caravan. The player gives no orders here. */
export class MarketBoard {
  readonly #content: ContentPack;
  readonly #items: readonly ItemRow[];
  readonly #recipes = find('#recipes', HTMLElement);
  readonly #crafts = find('#crafts', HTMLElement);
  readonly #next = find('#caravan-next', HTMLElement);
  readonly #last = find('#caravan-last', HTMLElement);

  constructor(content: ContentPack) {
    this.#content = content;
    const table = find('#market-items', HTMLElement);
    this.#items = content.items.map((def) => addItem(table, def));
  }

  show({ tick, stock, people, market }: Snapshot, format: Formatter): void {
    for (const { def, ...row } of this.#items) {
      const price = market.prices[def.id] ?? def.basePrice;
      const samples = market.history[def.id] ?? [];
      setText(row.stock, String(stock[def.id] ?? 0));
      setText(row.price, String(price));
      setText(row.bars, sparkline([...samples, price].slice(-BARS_SHOWN)));
      setText(row.trend, trendWord(samples, price));
    }
    setLines(
      this.#recipes,
      this.#content.recipes.map((recipe) => recipeLine(this.#content, recipe, format)),
    );
    const crafts = craftsInProgress(people, format);
    setLines(this.#crafts, crafts.length > 0 ? crafts : ['Nobody is crafting']);
    setText(this.#next, `Next visit in ${format.gameTime(Math.max(market.nextCaravanTick - tick, 0))}`);
    const { lastVisit } = market;
    setText(
      this.#last,
      lastVisit
        ? `Last visit at ${format.gameTime(lastVisit.tick)}: it ${caravanDeals(lastVisit, format)}`
        : 'It has not been here yet',
    );
  }
}

function addItem(table: HTMLElement, def: ItemDef): ItemRow {
  const row = document.createElement('tr');
  const name = document.createElement('th');
  name.scope = 'row';
  name.textContent = def.label;
  name.title = itemTitle(def);
  const stock = document.createElement('td');
  const price = document.createElement('td');
  const history = document.createElement('td');
  const bars = document.createElement('span');
  // The word next to it says the same to those who cannot see it.
  bars.ariaHidden = 'true';
  const trend = document.createElement('span');
  history.append(bars, ' ', trend);
  row.append(name, stock, price, history);
  table.append(row);
  return { def, stock, price, bars, trend };
}
