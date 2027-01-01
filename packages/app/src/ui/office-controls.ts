import type { ContentPack, JobId, MandateScope, RiskTolerance } from '@exiled-baron/content';
import type { Appointment, Command } from '@exiled-baron/sim';
import type { PersonDetail } from '../protocol.ts';
import { find, setText } from './dom.ts';
import { MANDATES, RISKS } from './inspector-text.ts';

const DEFAULT_BUDGET = 6;

/** Lets the player appoint, dismiss and set mandates. It only sends orders; the worker decides. */
export class OfficeControls {
  readonly #form = find('#office-form', HTMLFormElement);
  readonly #job = find('#office-job', HTMLSelectElement);
  readonly #scope = find('#office-scope', HTMLSelectElement);
  readonly #budget = find('#office-budget', HTMLInputElement);
  readonly #risk = find('#office-risk', HTMLSelectElement);
  readonly #submit = find('#office-submit', HTMLButtonElement);
  readonly #dismiss = find('#office-dismiss', HTMLButtonElement);
  #personId: number | null = null;
  #holdsJob = false;
  /** What the form was last filled from. */
  #source = '';

  constructor(content: ContentPack, send: (command: Command) => void) {
    addOptions(this.#job, content.jobs.map(({ id, label }) => [id, label]));
    addOptions(this.#scope, Object.entries(MANDATES));
    addOptions(this.#risk, Object.entries(RISKS));
    // The browser only submits once the budget is a whole number in range.
    this.#form.addEventListener('submit', (event) => {
      event.preventDefault();
      const personId = this.#personId;
      if (personId === null) {
        return;
      }
      const mandate = {
        mandateScope: this.#scope.value as MandateScope,
        budgetCap: this.#budget.valueAsNumber,
        riskTolerance: Number(this.#risk.value) as RiskTolerance,
      };
      send(
        this.#holdsJob
          ? { type: 'updateMandate', personId, ...mandate }
          : { type: 'appoint', personId, jobId: this.#job.value as JobId, ...mandate },
      );
    });
    this.#dismiss.addEventListener('click', () => {
      if (this.#personId !== null) {
        send({ type: 'dismiss', personId: this.#personId });
      }
    });
  }

  /** Hides the form for the dead. Fills it when the person or their mandate changes, so that typing is never undone by a mere tick. */
  show(detail: PersonDetail | null, alive = true): void {
    this.#form.hidden = !alive;
    this.#personId = detail?.id ?? null;
    const appointment = detail?.appointment ?? null;
    this.#holdsJob = appointment !== null;
    const source = JSON.stringify([detail?.id, appointment && mandateOf(appointment)]);
    const filled = source === this.#source;
    this.#source = detail ? source : '';
    if (!detail || filled) {
      return;
    }
    setText(this.#submit, appointment ? 'Update mandate' : 'Appoint');
    this.#dismiss.hidden = !appointment;
    // A job is given anew, not swapped: dismiss them first.
    this.#job.disabled = appointment !== null;
    if (appointment) {
      this.#job.value = appointment.jobId;
    } else {
      this.#job.selectedIndex = 0;
    }
    this.#scope.value = appointment?.mandateScope ?? 'self';
    this.#budget.valueAsNumber = appointment?.budgetCap ?? DEFAULT_BUDGET;
    this.#risk.value = String(appointment?.riskTolerance ?? 1);
  }
}

function mandateOf({ jobId, mandateScope, budgetCap, riskTolerance }: Readonly<Appointment>): unknown[] {
  return [jobId, mandateScope, budgetCap, riskTolerance];
}

function addOptions(select: HTMLSelectElement, options: readonly (readonly [string, string])[]): void {
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
}
