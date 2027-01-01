import { type ActivityScores, type ContentPack, MANDATE_SCOPES, RISK_TOLERANCES } from './types.ts';

/** Returns every problem found; an empty list means the pack is valid. */
export function validateContent(pack: ContentPack): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  const checkEntry = (type: string, id: string, label: string, labelName = 'label'): void => {
    if (!new RegExp(`^${type}\\.[a-z][a-z0-9_]*$`).test(id)) {
      problems.push(`${id}: ID must look like "${type}.lower_snake_case"`);
    }
    if (seen.has(id)) {
      problems.push(`${id}: duplicate ID`);
    }
    seen.add(id);
    if (label.trim() === '') {
      problems.push(`${id}: ${labelName} is empty`);
    }
  };

  const checkInteger = (owner: string, field: string, value: number, minimum?: number): void => {
    if (!Number.isSafeInteger(value) || (minimum !== undefined && value < minimum)) {
      const range = minimum === undefined ? '' : ` of at least ${minimum}`;
      problems.push(`${owner}: ${field} must be an integer${range}`);
    }
  };

  const idsOf = (entries: readonly { readonly id: string }[]): Set<string> =>
    new Set(entries.map(({ id }) => id));
  const activityIds = idsOf(pack.activities);
  const needIds = idsOf(pack.needs);
  const traitIds = idsOf(pack.traits);
  const jobIds = idsOf(pack.jobs);
  const routineIds = idsOf(pack.routines);

  const checkKnown = (owner: string, known: Set<string>, id: string): void => {
    if (!known.has(id)) {
      problems.push(`${owner}: refers to unknown ${id}`);
    }
  };
  const checkScores = (owner: string, scores: ActivityScores): void => {
    for (const [id, points] of Object.entries(scores)) {
      checkKnown(owner, activityIds, id);
      checkInteger(owner, `score of ${id}`, points);
    }
  };

  if (!pack.activities.some(({ needsCompany, effect }) => !needsCompany && effect?.id !== 'skim_coins')) {
    problems.push('activities: at least one activity must be possible alone');
  }
  checkInteger('content', 'ticksPerDay', pack.ticksPerDay, 1);

  for (const activity of pack.activities) {
    const { id } = activity;
    checkEntry('activity', id, activity.label);
    checkInteger(id, 'minTicks', activity.minTicks, 1);
    checkInteger(id, 'maxTicks', activity.maxTicks, 1);
    checkInteger(id, 'baseScore', activity.baseScore);
    checkInteger(id, 'workPriorityScore', activity.workPriorityScore, 0);
    if (activity.maxTicks < activity.minTicks) {
      problems.push(`${id}: maxTicks is below minTicks`);
    }
    for (const [needId, relief] of Object.entries(activity.relief)) {
      checkKnown(id, needIds, needId);
      checkInteger(id, `relief of ${needId}`, relief, 1);
    }
    if (activity.effect && activity.effect.id !== 'appoint_helper') {
      checkInteger(id, `coins of ${activity.effect.id}`, activity.effect.coins, 1);
    }
    if (activity.effect && activity.needsCompany !== (activity.effect.id === 'appoint_helper')) {
      problems.push(`${id}: needs company exactly if its effect is appoint_helper`);
    }
  }

  for (const { id, label } of pack.items) {
    checkEntry('item', id, label);
  }

  for (const { id, label, risePerTick } of pack.needs) {
    checkEntry('need', id, label);
    checkInteger(id, 'risePerTick', risePerTick, 1);
    if (!pack.activities.some(({ relief }) => Object.hasOwn(relief, id))) {
      problems.push(`${id}: no activity relieves it`);
    }
  }

  for (const { id, label, activityScores, warmth } of pack.traits) {
    checkEntry('trait', id, label);
    checkScores(id, activityScores);
    checkInteger(id, 'warmth', warmth);
  }

  for (const { id, label, activityScores, dailyWage, appoints } of pack.jobs) {
    checkEntry('job', id, label);
    checkScores(id, activityScores);
    checkInteger(id, 'dailyWage', dailyWage, 0);
    if (appoints !== null) {
      checkKnown(id, jobIds, appoints);
    }
  }

  for (const { id, label, blocks } of pack.routines) {
    checkEntry('routine', id, label);
    if (blocks[0]?.startTick !== 0) {
      problems.push(`${id}: the first block must start at tick 0`);
    }
    let previous = -1;
    for (const { startTick, activityScores } of blocks) {
      checkInteger(id, 'startTick', startTick, 0);
      if (startTick <= previous || startTick >= pack.ticksPerDay) {
        problems.push(`${id}: block at ${startTick} is out of order or outside the day`);
      }
      previous = startTick;
      checkScores(id, activityScores);
    }
  }

  const earlierWithRole = new Set<string>();
  for (const { id, name, traits, routineId, role } of pack.cast) {
    checkEntry('cast', id, name, 'name');
    checkKnown(id, routineIds, routineId);
    for (const traitId of traits) {
      checkKnown(id, traitIds, traitId);
    }
    if (new Set(traits).size !== traits.length) {
      problems.push(`${id}: has the same trait twice`);
    }
    if (role) {
      checkKnown(id, jobIds, role.jobId);
      if (!MANDATE_SCOPES.includes(role.mandateScope)) {
        problems.push(`${id}: unknown mandate scope ${role.mandateScope}`);
      }
      checkInteger(id, 'budgetCap', role.budgetCap, 0);
      if (!RISK_TOLERANCES.includes(role.riskTolerance)) {
        problems.push(`${id}: unknown risk tolerance ${role.riskTolerance}`);
      }
      // Also rules out loops.
      if (role.appointedBy !== null && !earlierWithRole.has(role.appointedBy)) {
        problems.push(`${id}: ${role.appointedBy} must come earlier in the cast and have a role`);
      }
      earlierWithRole.add(id);
    }
  }

  return problems;
}
