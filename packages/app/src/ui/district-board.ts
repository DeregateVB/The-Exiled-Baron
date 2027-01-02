import type { BuildingId, ContentPack, ZoneId } from '@exiled-baron/content';
import type { Command, WorksOption } from '@exiled-baron/sim';
import type { PlotSnapshot, Snapshot } from '../protocol.ts';
import {
  buildingOption,
  buildingState,
  createDistrictText,
  nextTierLine,
  plotLinks,
  plotUse,
  projectLine,
  villageLine,
  worksAbout,
  worksCheck,
  worksCommand,
  worksKey,
  worksOption,
} from './district-text.ts';
import { find, setLines, setOptions, setText } from './dom.ts';
import { type Formatter, REFUSALS } from './format.ts';

interface PlotCell {
  readonly button: HTMLButtonElement;
  readonly zone: HTMLElement;
  readonly use: HTMLElement;
  readonly links: HTMLElement;
  readonly heat: HTMLElement;
}

/** Shows the land and what is built on it. It only sends orders; the worker decides. */
export class DistrictBoard {
  readonly #content: ContentPack;
  readonly #text: ReturnType<typeof createDistrictText>;
  readonly #send: (command: Command) => void;
  readonly #tier = find('#village-tier', HTMLElement);
  readonly #next = find('#village-next', HTMLElement);
  readonly #grid = find('#plots', HTMLElement);
  readonly #projects = find('#projects', HTMLElement);
  readonly #hint = find('#plot-hint', HTMLElement);
  readonly #form = find('#plot-form', HTMLFormElement);
  readonly #title = find('#plot-title', HTMLElement);
  readonly #zone = find('#plot-zone', HTMLSelectElement);
  readonly #setZone = find('#plot-set-zone', HTMLButtonElement);
  readonly #building = find('#plot-building', HTMLSelectElement);
  readonly #build = find('#plot-build', HTMLButtonElement);
  readonly #cancel = find('#plot-cancel', HTMLButtonElement);
  readonly #state = find('#plot-state', HTMLElement);
  readonly #new = find('#plot-new', HTMLElement);
  readonly #buildingAbout = find('#plot-building-about', HTMLElement);
  readonly #works = find('#plot-works', HTMLElement);
  readonly #worksKind = find('#works-kind', HTMLSelectElement);
  readonly #worksAbout = find('#works-about', HTMLElement);
  readonly #worksPerson = find('#works-person', HTMLSelectElement);
  readonly #worksCheck = find('#works-check', HTMLElement);
  readonly #worksOrder = find('#works-order', HTMLButtonElement);
  readonly #cells = new Map<number, PlotCell>();
  /** Which activity counts as building. */
  readonly #buildingActivity: string | undefined;
  #chosenId: number | null = null;
  #latest: Snapshot | null = null;
  #format: Formatter | null = null;

  constructor(content: ContentPack, send: (command: Command) => void) {
    this.#content = content;
    this.#text = createDistrictText(content);
    this.#send = send;
    this.#buildingActivity = content.activities.find(({ effect }) => effect?.id === 'build_project')?.id;
    this.#zone.replaceChildren(...content.zones.map(({ id, label }) => new Option(label, id)));
    // The buildings follow the chosen zone, not that of the plot, so both orders can be given in one pause.
    this.#zone.addEventListener('change', () => {
      this.#listBuildings();
    });
    this.#setZone.addEventListener('click', () => {
      if (this.#chosenId !== null) {
        send({ type: 'setZone', plotId: this.#chosenId, zoneId: this.#zone.value as ZoneId });
      }
    });
    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.#chosenId !== null) {
        send({
          type: 'queueBuild',
          plotId: this.#chosenId,
          buildingId: this.#building.value as BuildingId,
        });
      }
    });
    this.#building.addEventListener('change', () => {
      this.#describeBuilding();
    });
    for (const select of [this.#worksKind, this.#worksPerson]) {
      select.addEventListener('change', () => {
        this.#showChosen();
      });
    }
    this.#worksOrder.addEventListener('click', () => {
      const plotId = this.#chosenId;
      const personId = Number(this.#worksPerson.value);
      if (plotId !== null) {
        const plot = this.#latest?.village.plots.find(({ id }) => id === plotId);
        const option = plot?.works.find((entry) => worksKey(entry) === this.#worksKind.value);
        if (option) {
          send(worksCommand(option, plotId, personId));
        }
      }
    });
    this.#cancel.addEventListener('click', () => {
      if (this.#chosenId !== null) {
        this.#send({ type: 'cancelBuild', plotId: this.#chosenId });
      }
    });
  }

  /** For a world that starts, possibly in place of another. */
  clear(): void {
    this.#grid.replaceChildren();
    this.#cells.clear();
    this.#chosenId = null;
    this.#latest = null;
  }

  /** Without a running world there is nobody to give orders to. */
  disable(): void {
    for (const control of [this.#setZone, this.#build, this.#cancel, this.#worksOrder]) {
      control.disabled = true;
    }
  }

  show(snapshot: Snapshot, format: Formatter): void {
    this.#latest = snapshot;
    this.#format = format;
    const { village, people } = snapshot;
    const { plots, projects } = village;
    setText(this.#tier, villageLine(village, this.#text));
    setText(this.#next, nextTierLine(this.#content, village.tierId));
    this.#grid.style.setProperty('--columns', String(Math.max(...plots.map(({ x }) => x)) + 1));
    for (const plot of plots) {
      const cell = this.#cells.get(plot.id) ?? this.#addCell(plot);
      setText(cell.zone, `${plot.id} ${this.#text.zone(plot.zoneId)}`);
      setText(cell.use, plotUse(plot, projects, this.#text));
      setText(cell.links, plotLinks(plot, plots));
      setText(cell.heat, `Value ${plot.landValue}, noise ${plot.noise}, hazard ${plot.hazard}`);
      const pressed = String(plot.id === this.#chosenId);
      if (cell.button.ariaPressed !== pressed) {
        cell.button.ariaPressed = pressed;
      }
    }
    const builders = people
      .filter(({ activityId }) => activityId !== null && activityId === this.#buildingActivity)
      .map(({ id }) => format.person(id));
    const lines = projects.map((project, index) => projectLine(project, index, builders, this.#text, format.person));
    setLines(this.#projects, lines.length > 0 ? lines : ['Nothing is being built']);
    this.#showChosen();
  }

  #choose(plotId: number): void {
    this.#chosenId = plotId;
    const plot = this.#latest?.village.plots.find(({ id }) => id === plotId);
    if (plot?.zoneId) {
      this.#zone.value = plot.zoneId;
    }
    this.#listBuildings();
    if (this.#latest && this.#format) {
      this.show(this.#latest, this.#format);
    }
  }

  #listBuildings(): void {
    const format = this.#format;
    if (format) {
      this.#building.replaceChildren(
        ...this.#content.buildings
          .filter(({ zoneId }) => zoneId === this.#zone.value)
          .map((building) => new Option(buildingOption(building, format), building.id)),
      );
    }
    this.#describeBuilding();
  }

  #describeBuilding(): void {
    const building = this.#content.buildings.find(({ id }) => id === this.#building.value);
    setText(this.#buildingAbout, building?.about ?? '');
  }

  /** Whether an order is possible is checked again on its tick, because others may be waiting. */
  #showChosen(): void {
    const village = this.#latest?.village;
    const plot = village?.plots.find(({ id }) => id === this.#chosenId);
    this.#hint.hidden = plot !== undefined;
    this.#form.hidden = plot === undefined;
    if (!plot || !village) {
      return;
    }
    const isPlanned = village.projects.some(({ plotId }) => plotId === plot.id);
    const use = plotUse(plot, village.projects, this.#text);
    setText(this.#title, `Plot ${plot.id}, ${this.#text.zone(plot.zoneId)}: ${use}`);
    const isFree = plot.buildingId === null && !isPlanned;
    this.#setZone.disabled = !isFree;
    this.#build.disabled = !isFree;
    this.#cancel.disabled = !isPlanned;
    setLines(this.#state, buildingState(plot, this.#content, this.#text));
    this.#new.hidden = plot.buildingId !== null;
    this.#setZone.hidden = plot.buildingId !== null;
    this.#build.hidden = plot.buildingId !== null;
    this.#works.hidden = plot.works.length === 0;
    if (this.#format) {
      this.#showWorks(plot, plot.works, this.#format);
    }
  }

  #showWorks(plot: PlotSnapshot, works: readonly WorksOption[], format: Formatter): void {
    setOptions(
      this.#worksKind,
      works.map((option) => [worksKey(option), worksOption(plot, option, this.#content, format)]),
    );
    const option = works.find((entry) => worksKey(entry) === this.#worksKind.value);
    if (!option) {
      return;
    }
    const jobOf = (personId: number) => this.#latest?.people.find(({ id }) => id === personId)?.jobId ?? null;
    setOptions(
      this.#worksPerson,
      option.candidates.map(({ personId }) => [String(personId), `${format.person(personId)}, ${format.job(jobOf(personId))}`]),
    );
    const candidate = option.candidates.find(({ personId }) => String(personId) === this.#worksPerson.value);
    setText(this.#worksAbout, worksAbout(plot, option, this.#content, format));
    setText(this.#worksCheck, worksCheck(plot, option, candidate, this.#content, format, REFUSALS));
    // Otherwise possible, because a new mandate or another order may be waiting already.
    this.#worksOrder.disabled = !candidate;
  }

  #addCell({ id }: PlotSnapshot): PlotCell {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => {
      this.#choose(id);
    });
    const line = (): HTMLElement => button.appendChild(document.createElement('span'));
    const cell = { button, zone: line(), use: line(), links: line(), heat: line() };
    this.#grid.append(button);
    this.#cells.set(id, cell);
    return cell;
  }
}
