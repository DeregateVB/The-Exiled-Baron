import {
  DEED_IDS,
  type ActivityDef,
  type ActivityScores,
  type ContentPack,
  type DeedCount,
  DESIGN_STATUSES,
  type DesignNotes,
  type Heat,
  type ItemQuantity,
  MANDATE_SCOPES,
  MAX_BUILDING_LEVEL,
  type IntegerRange,
  type OverseerDef,
  type PersonEffect,
  type PlaceEffect,
  type PlotLink,
  RISK_TOLERANCES,
  type Training,
  type WorksCost,
} from './types.ts';

/** Heat runs from 0 to this on every plot. */
export const HEAT_MAX = 100;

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
  const itemIds = idsOf(pack.items);

  const checkKnown = (owner: string, known: Set<string>, id: string): void => {
    if (!known.has(id)) {
      problems.push(`${owner}: refers to unknown ${id}`);
    }
  };
  const checkTier = (owner: string, field: string, value: number, minimum: number): void => {
    checkInteger(owner, field, value, minimum);
    if (value > 999) {
      problems.push(`${owner}: ${field} is above 999`);
    }
  };
  const checkScores = (owner: string, scores: ActivityScores): void => {
    for (const [id, points] of Object.entries(scores)) {
      checkKnown(owner, activityIds, id);
      checkInteger(owner, `score of ${id}`, points);
    }
  };

  const dungeonIds = idsOf(pack.dungeons);
  const skillIds = idsOf(pack.skills);
  /** What grows with use. */
  const trainable = new Set([...idsOf(pack.stats), ...skillIds]);
  const numbers = new Set([...trainable, ...idsOf(pack.derivedStats)]);
  const checkTraining = (owner: string, training: Training): void => {
    for (const [id, xp] of Object.entries(training)) {
      checkKnown(owner, trainable, id);
      checkInteger(owner, `training of ${id}`, xp, 1);
    }
  };
  const checkDeed = (owner: string, { deed, count }: DeedCount): void => {
    checkKnown(owner, new Set<string>([...DEED_IDS, ...dungeonIds]), deed);
    checkInteger(owner, `count of ${deed}`, count, 1);
  };
  const checkRange = (owner: string, { min, max }: IntegerRange): void => {
    checkTier(owner, 'min', min, 1);
    checkTier(owner, 'max', max, 1);
    if (max < min) {
      problems.push(`${owner}: max is below min`);
    }
  };
  const checkEffects = (owner: string, effects: readonly PersonEffect[]): void => {
    for (const effect of effects) {
      switch (effect.id) {
        case 'modify_stat':
          checkKnown(owner, numbers, effect.statId);
          checkInteger(owner, `value for ${effect.statId}`, effect.value);
          if (effect.when?.id === 'in_dungeon') {
            checkKnown(owner, dungeonIds, effect.when.dungeonId);
          } else if (effect.when?.id === 'ally_harmed') {
            checkInteger(owner, 'ticks of ally_harmed', effect.when.ticks, 1);
          }
          break;
        case 'skill_gain':
          checkInteger(owner, 'percent of skill_gain', effect.percent, -100);
          checkTier(owner, 'belowValue of skill_gain', effect.belowValue, 1);
          break;
        case 'modify_ceiling':
        case 'peer_feeling':
          checkInteger(owner, `points of ${effect.id}`, effect.points);
          break;
        case 'on_fatal':
          checkInteger(owner, 'cooldownTicks of on_fatal', effect.cooldownTicks, 1);
          break;
      }
    }
  };

  /** Taking something apart never gives more than went into making it, or goods would multiply. */
  const checkDismantling = (
    owner: string,
    inputs: readonly ItemQuantity[],
    outputs: readonly ItemQuantity[],
  ): void => {
    const [source] = inputs;
    if (!source || inputs.length > 1) {
      problems.push(`${owner}: takes apart exactly one kind of item`);
      return;
    }
    for (const maker of pack.recipes.filter(({ kind }) => kind === 'craft')) {
      const made = maker.outputs.find(({ itemId }) => itemId === source.itemId)?.quantity ?? 0;
      const returnsTooMuch = outputs.some(({ itemId, quantity }) => {
        const spent = maker.inputs.find((input) => input.itemId === itemId)?.quantity ?? 0;
        return quantity * made > spent * source.quantity;
      });
      if (made > 0 && returnsTooMuch) {
        problems.push(`${owner}: gives back more than ${maker.id} uses`);
      }
    }
  };

  const checkWorks = (owner: string, { coinCost, stockCost, workTicks }: WorksCost): void => {
    checkInteger(owner, 'coinCost', coinCost, 1);
    checkInteger(owner, 'workTicks', workTicks, 1);
    for (const { itemId, quantity } of stockCost) {
      checkKnown(owner, itemIds, itemId);
      checkInteger(owner, `quantity of ${itemId}`, quantity, 1);
    }
    if (new Set(stockCost.map(({ itemId }) => itemId)).size !== stockCost.length) {
      problems.push(`${owner}: names an item twice`);
    }
  };
  const checkOverseer = (owner: string, { skillId, appeal }: OverseerDef): void => {
    checkKnown(owner, skillIds, skillId);
    for (const [traitId, points] of Object.entries(appeal)) {
      checkKnown(owner, traitIds, traitId);
      checkInteger(owner, `appeal to ${traitId}`, points);
    }
  };
  const checkPercent = (owner: string, field: string, value: number): void => {
    checkInteger(owner, field, value, 1);
    if (value > 100) {
      problems.push(`${owner}: ${field} is above 100`);
    }
  };
  /** Goods may come back, but never more than went in. */
  const checkExtraOutput = (
    owner: string,
    { recipeId, itemId, quantity }: Extract<PlaceEffect, { id: 'extra_output' }>,
  ): void => {
    const recipe = pack.recipes.find(({ id }) => id === recipeId);
    if (!recipe) {
      problems.push(`${owner}: refers to unknown ${recipeId}`);
    } else if (recipe.kind === 'dismantle') {
      const before = recipe.outputs.find((output) => output.itemId === itemId)?.quantity ?? 0;
      const others = recipe.outputs.filter((output) => output.itemId !== itemId);
      checkDismantling(owner, recipe.inputs, [...others, { itemId, quantity: before + quantity }]);
    } else if (quantity >= (recipe.inputs.find((input) => input.itemId === itemId)?.quantity ?? 0)) {
      problems.push(`${owner}: gives back as much as ${recipeId} uses`);
    }
  };
  const checkPlaceEffects = (owner: string, effects: readonly PlaceEffect[]): void => {
    for (const effect of effects) {
      switch (effect.id) {
        case 'activity_scores':
          checkScores(owner, effect.scores);
          break;
        case 'extra_relief': {
          const activity = pack.activities.find(({ id }) => id === effect.activityId);
          if (activity?.relief[effect.needId] === undefined) {
            problems.push(`${owner}: ${effect.activityId} does not relieve ${effect.needId}`);
          }
          checkInteger(owner, 'points of extra_relief', effect.points, 1);
          break;
        }
        case 'vigilance':
          checkInteger(owner, 'points of vigilance', effect.points);
          break;
        case 'quarrel_chance':
          checkInteger(owner, 'percent of quarrel_chance', effect.percent);
          break;
        case 'settle_quarrels':
          checkPercent(owner, 'feelingPercent', effect.feelingPercent);
          checkPercent(owner, 'injuryPercent', effect.injuryPercent);
          checkInteger(owner, 'injuredTicks', effect.injuredTicks, 1);
          break;
        case 'extra_loot':
          checkKnown(owner, itemIds, effect.itemId);
          checkInteger(owner, 'quantity of extra_loot', effect.quantity, 1);
          break;
        case 'extra_output':
          checkKnown(owner, itemIds, effect.itemId);
          checkInteger(owner, 'quantity of extra_output', effect.quantity, 1);
          checkPercent(owner, 'percent of extra_output', effect.percent);
          checkExtraOutput(owner, effect);
          break;
        case 'strict_audit':
          checkPercent(owner, 'percent of strict_audit', effect.percent);
          checkInteger(owner, 'loyalty of strict_audit', effect.loyalty);
          break;
        case 'drill':
          effect.jobIds.forEach((jobId) => {
            checkKnown(owner, jobIds, jobId);
          });
          checkTraining(owner, effect.training);
          checkTier(owner, 'belowValue of drill', effect.belowValue, 2);
          checkInteger(owner, 'unguidedNerve', effect.unguidedNerve, 0);
          break;
      }
    }
  };

  const isAlwaysPossible = ({ needsCompany, effect }: ActivityDef): boolean =>
    !needsCompany && (effect === null || effect.id === 'mint_coins');
  if (!pack.activities.some(isAlwaysPossible)) {
    problems.push('activities: at least one activity must be possible alone');
  }
  for (const effectId of ['join_party', 'be_away'] as const) {
    const count = pack.activities.filter(({ effect }) => effect?.id === effectId).length;
    if (count > 1 || (count === 0 && pack.dungeons.length > 0)) {
      problems.push(`activities: dungeons need exactly one activity with the effect ${effectId}`);
    }
  }
  for (const kind of ['craft', 'dismantle'] as const) {
    const count = pack.activities.filter(
      ({ effect }) => effect?.id === 'run_recipe' && effect.kind === kind,
    ).length;
    if (count > 1 || (count === 0 && pack.recipes.some((recipe) => recipe.kind === kind))) {
      problems.push(`activities: recipes need exactly one activity of the kind ${kind}`);
    }
  }
  const builderActivities = pack.activities.filter(({ effect }) => effect?.id === 'build_project').length;
  if (builderActivities > 1 || (builderActivities === 0 && pack.buildings.length > 0)) {
    problems.push('activities: buildings need exactly one activity with the effect build_project');
  }
  checkInteger('content', 'ticksPerDay', pack.ticksPerDay, 1);
  checkInteger('content', 'eventIntervalTicks', pack.eventIntervalTicks, 1);

  for (const activity of pack.activities) {
    const { id } = activity;
    checkEntry('activity', id, activity.label);
    checkInteger(id, 'minTicks', activity.minTicks, 1);
    checkInteger(id, 'maxTicks', activity.maxTicks, 1);
    checkInteger(id, 'baseScore', activity.baseScore);
    checkInteger(id, 'workPriorityScore', activity.workPriorityScore, 0);
    checkInteger(id, 'injuredScore', activity.injuredScore);
    if (activity.maxTicks < activity.minTicks) {
      problems.push(`${id}: maxTicks is below minTicks`);
    }
    for (const [needId, relief] of Object.entries(activity.relief)) {
      checkKnown(id, needIds, needId);
      checkInteger(id, `relief of ${needId}`, relief, 1);
    }
    if (activity.effect && 'coins' in activity.effect) {
      checkInteger(id, `coins of ${activity.effect.id}`, activity.effect.coins, 1);
    }
    checkTraining(id, activity.training);
    if (activity.effect && activity.needsCompany !== (activity.effect.id === 'appoint_helper')) {
      problems.push(`${id}: needs company exactly if its effect is appoint_helper`);
    }
  }

  for (const { id, label, basePrice, tier, targetStock } of pack.items) {
    checkEntry('item', id, label);
    checkInteger(id, 'basePrice', basePrice, 1);
    checkTier(id, 'tier', tier, 1);
    checkInteger(id, 'targetStock', targetStock, 1);
  }

  const itemById = new Map(pack.items.map((item) => [item.id, item]));
  for (const { id, label, kind, inputs, outputs, workTicks, jobIds: allowed, minTier, skillId, training } of pack.recipes) {
    checkEntry('recipe', id, label);
    checkTraining(id, training);
    if (skillId !== null) {
      checkKnown(id, skillIds, skillId);
    }
    checkInteger(id, 'workTicks', workTicks, 1);
    checkTier(id, 'minTier', minTier, 1);
    for (const [name, entries] of Object.entries({ inputs, outputs })) {
      if (entries.length === 0) {
        problems.push(`${id}: has no ${name}`);
      }
      for (const { itemId, quantity } of entries) {
        checkKnown(id, itemIds, itemId);
        checkInteger(id, `quantity of ${itemId}`, quantity, 1);
      }
    }
    const used = [...inputs, ...outputs].map(({ itemId }) => itemId);
    if (new Set(used).size !== used.length) {
      problems.push(`${id}: names an item twice`);
    }
    if (allowed.length === 0) {
      problems.push(`${id}: no job can do it`);
    }
    for (const jobId of allowed) {
      checkKnown(id, jobIds, jobId);
      if ((pack.jobs.find((job) => job.id === jobId)?.craftTier ?? minTier) < minTier) {
        problems.push(`${id}: ${jobId} is not skilled enough for it`);
      }
    }
    if (kind === 'craft' && outputs.some(({ itemId }) => (itemById.get(itemId)?.tier ?? 1) > minTier)) {
      problems.push(`${id}: minTier is below the tier of what it makes`);
    }
    if (kind === 'dismantle') {
      checkDismantling(id, inputs, outputs);
    }
  }

  const { caravan } = pack;
  for (const field of ['intervalTicks', 'goodsPerVisit', 'maxQuantity', 'reserve'] as const) {
    checkInteger('caravan', field, caravan[field], 1);
  }
  for (const field of ['buyPercent', 'sellPercent', 'maxTreasuryPercent'] as const) {
    checkInteger('caravan', field, caravan[field], 0);
  }
  if (caravan.buyPercent >= 100 || caravan.sellPercent <= 100) {
    problems.push('caravan: it must pay less than the local price and ask for more');
  }
  checkTraining('caravan', caravan.training);
  if (caravan.maxTreasuryPercent > 100) {
    problems.push('caravan: maxTreasuryPercent is above 100');
  }
  for (const list of [caravan.buys, caravan.sells]) {
    for (const itemId of list) {
      checkKnown('caravan', itemIds, itemId);
    }
    if (new Set(list).size !== list.length) {
      problems.push('caravan: names an item twice');
    }
  }

  for (const { id, label, risePerTick } of pack.needs) {
    checkEntry('need', id, label);
    checkInteger(id, 'risePerTick', risePerTick, 1);
    if (!pack.activities.some(({ relief }) => Object.hasOwn(relief, id))) {
      problems.push(`${id}: no activity relieves it`);
    }
  }

  for (const { id, label, activityScores, warmth, effects } of pack.traits) {
    checkEntry('trait', id, label);
    checkScores(id, activityScores);
    checkInteger(id, 'warmth', warmth);
    checkEffects(id, effects);
  }

  for (const { id, label, activityScores, readiness, craftTier, dailyWage, appoints, training } of pack.jobs) {
    checkEntry('job', id, label);
    checkScores(id, activityScores);
    checkInteger(id, 'readiness', readiness, 0);
    checkTier(id, 'craftTier', craftTier, 0);
    checkInteger(id, 'dailyWage', dailyWage, 0);
    checkTraining(id, training);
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

  for (const dungeon of pack.dungeons) {
    const { id, lootTable } = dungeon;
    checkEntry('dungeon', id, dungeon.label);
    checkTraining(id, dungeon.training);
    checkInteger(id, 'dangerRating', dungeon.dangerRating, 1);
    if (dungeon.dangerRating > 999) {
      problems.push(`${id}: dangerRating is above 999`);
    }
    for (const field of ['maxPressure', 'pressureRiseTicks', 'travelTicks', 'minDelveTicks'] as const) {
      checkInteger(id, field, dungeon[field], 1);
    }
    checkInteger(id, 'pressureRelief', dungeon.pressureRelief, 0);
    checkInteger(id, 'maxDelveTicks', dungeon.maxDelveTicks, 1);
    if (dungeon.maxDelveTicks < dungeon.minDelveTicks) {
      problems.push(`${id}: maxDelveTicks is below minDelveTicks`);
    }
    if (lootTable.length === 0) {
      problems.push(`${id}: the loot table is empty`);
    }
    for (const { itemId, minQty, maxQty, weight } of lootTable) {
      checkKnown(id, itemIds, itemId);
      checkInteger(id, `minQty of ${itemId}`, minQty, 1);
      checkInteger(id, `maxQty of ${itemId}`, maxQty, 1);
      checkInteger(id, `weight of ${itemId}`, weight, 1);
      if (maxQty < minQty) {
        problems.push(`${id}: maxQty of ${itemId} is below minQty`);
      }
    }
  }

  const checkHeat = (owner: string, heat: Heat): void => {
    for (const field of ['landValue', 'noise', 'hazard'] as const) {
      checkInteger(owner, field, heat[field]);
    }
  };

  const zoneIds = idsOf(pack.zones);
  for (const { id, label, heat } of pack.zones) {
    checkEntry('zone', id, label);
    checkHeat(id, heat);
  }

  const checkLevels = (owner: string, field: string, values: readonly unknown[]): void => {
    if (values.length !== MAX_BUILDING_LEVEL) {
      problems.push(`${owner}: ${field} must have a value for each level from 1 to ${MAX_BUILDING_LEVEL}`);
    }
  };
  const buildingIds = idsOf(pack.buildings);
  for (const building of pack.buildings) {
    const { id, label, zoneId, levelTable, effects, upgrade } = building;
    checkEntry('building', id, label);
    checkKnown(id, zoneIds, zoneId);
    checkWorks(id, building);
    for (const field of ['beds', 'moduleSlots', 'upkeep'] as const) {
      checkLevels(id, field, levelTable[field]);
      levelTable[field].forEach((value, index) => {
        checkInteger(id, `${field} at level ${index + 1}`, value, 0);
      });
    }
    checkLevels(id, 'heat', levelTable.heat);
    levelTable.heat.forEach((heat) => {
      checkHeat(id, heat);
    });
    checkLevels(id, 'effects', effects);
    effects.forEach((entries) => {
      checkPlaceEffects(id, entries);
    });
    if (upgrade) {
      checkOverseer(id, upgrade);
      upgrade.jobIds.forEach((jobId) => {
        checkKnown(id, jobIds, jobId);
      });
      if (upgrade.jobIds.length === 0 || upgrade.steps.length !== MAX_BUILDING_LEVEL - 1) {
        problems.push(`${id}: an upgrade needs someone in charge and ${MAX_BUILDING_LEVEL - 1} steps`);
      }
      upgrade.steps.forEach((step, index) => {
        checkWorks(id, step);
        checkTier(id, 'minSkill', step.minSkill, 1);
        if (step.minSkill < (upgrade.steps[index - 1]?.minSkill ?? 1)) {
          problems.push(`${id}: level ${index + 2} asks for less skill than the one before`);
        }
      });
    }
  }

  const { planned, modules } = pack;
  const plannedEntries = [...planned.jobs, ...planned.zones, ...planned.buildings, ...planned.crafts];
  const knownJobs = new Set([...jobIds, ...idsOf(planned.jobs)]);
  const places = new Set([...zoneIds, ...buildingIds, ...idsOf([...planned.zones, ...planned.buildings])]);
  const deferredIds = idsOf(plannedEntries.filter(({ status }) => status === 'deferred'));
  /** All that design texts may name. */
  const named = new Set([...knownJobs, ...places, ...idsOf(planned.crafts), ...idsOf(modules), ...itemIds, ...dungeonIds]);
  const checkDesign = (owner: string, { status, effect, tradeOff, notes }: DesignNotes): void => {
    if (!DESIGN_STATUSES.includes(status)) {
      problems.push(`${owner}: unknown status ${status}`);
    }
    for (const [field, text] of Object.entries({ effect, tradeOff, notes })) {
      if (text.trim() === '') {
        problems.push(`${owner}: ${field} is empty`);
      }
      for (const [id] of text.matchAll(/\b(?:building|craft|dungeon|item|job|module|zone)\.[a-z][a-z0-9_]*/g)) {
        checkKnown(owner, named, id);
      }
    }
  };
  for (const [type, entries] of [
    ['job', planned.jobs],
    ['zone', planned.zones],
    ['building', planned.buildings],
    ['craft', planned.crafts],
  ] as const) {
    for (const entry of entries) {
      checkEntry(type, entry.id, entry.label);
      checkTier(entry.id, 'minRank', entry.minRank, 1);
      if (entry.branch.trim() === '') {
        problems.push(`${entry.id}: branch is empty`);
      }
      checkDesign(entry.id, entry);
    }
  }
  for (const entry of modules) {
    const { id, label, attachesTo, installedBy, otherInstallers, status, play } = entry;
    checkEntry('module', id, label);
    checkDesign(id, entry);
    attachesTo.forEach((place) => {
      checkKnown(id, places, place);
    });
    installedBy.forEach((jobId) => {
      checkKnown(id, knownJobs, jobId);
    });
    if (attachesTo.length === 0 || installedBy.length + otherInstallers.length === 0) {
      problems.push(`${id}: needs a place to fit into and someone to install it`);
    }
    for (const list of [attachesTo, installedBy, otherInstallers]) {
      if (new Set<string>(list).size !== list.length || list.some((name) => name.trim() === '')) {
        problems.push(`${id}: names a place or installer twice, or an empty one`);
      }
    }
    if ((status === 'active') !== (play !== null)) {
      problems.push(`${id}: needs numbers exactly if it is active`);
    }
    if (play) {
      checkWorks(id, play);
      checkOverseer(id, play);
      checkTier(id, 'minSkill', play.minSkill, 1);
      checkInteger(id, 'upkeep', play.upkeep, 0);
      checkHeat(id, play.heat);
      checkPlaceEffects(id, play.effects);
      if (play.effects.length === 0 || play.about.trim() === '') {
        problems.push(`${id}: does nothing, or does not say what`);
      }
      if (!installedBy.some((jobId) => jobIds.has(jobId))) {
        problems.push(`${id}: nobody with a playable job can install it`);
      }
      if (!attachesTo.some((place) => buildingIds.has(place) || zoneIds.has(place))) {
        problems.push(`${id}: fits into nothing that is playable`);
      }
    }
    if ((status === 'deferred') !== attachesTo.every((place) => deferredIds.has(place))) {
      problems.push(`${id}: is deferred exactly if everything it fits into is`);
    }
  }

  const tierIds = idsOf(pack.tiers);
  const [lowest] = pack.tiers;
  if (!lowest || lowest.minPopulation !== 0 || lowest.minBuildings !== 0 || lowest.maxHazard !== HEAT_MAX) {
    problems.push(`tiers: the first must fit any settlement, with maxHazard ${HEAT_MAX}`);
  }
  pack.tiers.forEach((tier, index) => {
    const { id, label } = tier;
    checkEntry('tier', id, label);
    for (const field of ['minPopulation', 'minBuildings', 'maxHazard', 'populationLimit'] as const) {
      checkInteger(id, field, tier[field], 0);
    }
    const previous = pack.tiers[index - 1];
    if (
      previous &&
      (tier.minPopulation < previous.minPopulation ||
        tier.minBuildings < previous.minBuildings ||
        tier.maxHazard > previous.maxHazard ||
        tier.populationLimit < previous.populationLimit)
    ) {
      problems.push(`${id}: asks for less or allows less than ${previous.id}`);
    }
    if (previous && tier.minPopulation > previous.populationLimit) {
      problems.push(`${id}: cannot be reached, because ${previous.id} allows too few people`);
    }
  });

  const { columns, rows, roads, rivers, start } = pack.village;
  checkInteger('village', 'columns', columns, 1);
  checkInteger('village', 'rows', rows, 1);
  checkHeat('village', pack.village.baseHeat);
  checkHeat('village', pack.village.roadHeat);
  checkHeat('village', pack.village.riverHeat);
  const isPlot = (id: number): boolean => Number.isSafeInteger(id) && id >= 1 && id <= columns * rows;
  const checkLinks = (name: string, links: readonly PlotLink[]): void => {
    const known = new Set<string>();
    for (const [a, b] of links) {
      const isSideBySide = b - a === 1 && a % columns !== 0;
      if (!isPlot(a) || !isPlot(b) || !(isSideBySide || b - a === columns)) {
        problems.push(`village: the ${name} from ${a} to ${b} must lead to the next plot east or south`);
      }
      if (known.has(`${a}-${b}`)) {
        problems.push(`village: the ${name} from ${a} to ${b} is there twice`);
      }
      known.add(`${a}-${b}`);
    }
  };
  checkLinks('road', roads);
  checkLinks('river', rivers);
  for (const { plotId, buildingId } of start) {
    checkKnown('village', buildingIds, buildingId);
    if (!isPlot(plotId)) {
      problems.push(`village: there is no plot ${plotId} for ${buildingId}`);
    }
  }
  if (new Set(start.map(({ plotId }) => plotId)).size !== start.length) {
    problems.push('village: two buildings start on the same plot');
  }

  const { newcomers } = pack;
  checkInteger('newcomers', 'maxTraits', newcomers.maxTraits, 0);
  if (newcomers.maxTraits > newcomers.traitIds.length) {
    problems.push('newcomers: maxTraits is above the number of traits');
  }
  const names = [...newcomers.names, ...pack.cast.map(({ name }) => name)];
  if (new Set(names).size !== names.length || names.some((name) => name.trim() === '')) {
    problems.push('newcomers: names must be unique, also among the cast, and not empty');
  }
  newcomers.traitIds.forEach((id) => {
    checkKnown('newcomers', traitIds, id);
  });
  newcomers.routineIds.forEach((id) => {
    checkKnown('newcomers', routineIds, id);
  });
  if (new Set(newcomers.traitIds).size !== newcomers.traitIds.length) {
    problems.push('newcomers: names a trait twice');
  }

  for (const { id, label, chance, chancePerHazard, minTierId, effect } of pack.events) {
    checkEntry('event', id, label);
    checkInteger(id, 'chance', chance, 1);
    checkInteger(id, 'chancePerHazard', chancePerHazard, 0);
    if (minTierId !== null) {
      checkKnown(id, tierIds, minTierId);
    }
    switch (effect.id) {
      case 'welcome_newcomer':
        if (newcomers.routineIds.length === 0) {
          problems.push(`${id}: newcomers have no routine to choose from`);
        }
        break;
      case 'tax_purses':
        checkInteger(id, 'percent', effect.percent, 1);
        if (effect.percent > 100) {
          problems.push(`${id}: percent is above 100`);
        }
        break;
      case 'mint_toll':
        checkInteger(id, 'coins', effect.coins, 1);
        checkInteger(id, 'landValuePerCoin', effect.landValuePerCoin, 1);
        break;
      case 'lose_stock':
        checkInteger(id, 'maxQuantity', effect.maxQuantity, 1);
        if (effect.itemIds.length === 0) {
          problems.push(`${id}: names no goods`);
        }
        effect.itemIds.forEach((itemId) => {
          checkKnown(id, itemIds, itemId);
        });
        break;
      case 'raise_pressure':
        checkKnown(id, dungeonIds, effect.dungeonId);
        checkInteger(id, 'points', effect.points, 1);
        break;
    }
  }
  if (pack.events.reduce((sum, { chance }) => sum + chance, 0) > 100) {
    problems.push('events: together the chances are above 100');
  }

  for (const { id, label, short } of pack.stats) {
    checkEntry('stat', id, label);
    if (short.trim() === '') {
      problems.push(`${id}: short is empty`);
    }
  }
  for (const { id, label } of pack.skills) {
    checkEntry('skill', id, label);
  }
  for (const { id, label, base, sources, percent } of pack.derivedStats) {
    checkEntry('stat', id, label);
    checkInteger(id, 'base', base);
    checkInteger(id, 'percent', percent, 0);
    for (const [source, weight] of Object.entries(sources)) {
      // Never from another derived stat, so there are no loops.
      checkKnown(id, trainable, source);
      checkInteger(id, `weight of ${source}`, weight, 1);
    }
  }
  if (pack.ranks[0]?.minValue !== 1) {
    problems.push('ranks: the first must start at 1');
  }
  pack.ranks.forEach(({ id, label, minValue }, index) => {
    checkEntry('rank', id, label);
    checkTier(id, 'minValue', minValue, 1);
    if (minValue <= (pack.ranks[index - 1]?.minValue ?? 0)) {
      problems.push(`${id}: does not start above the rank before it`);
    }
  });
  for (const { id, label, reveal, effects } of pack.gifts) {
    checkEntry('gift', id, label);
    checkEffects(id, effects);
    if (reveal) {
      checkDeed(id, reveal);
    }
  }
  for (const { id, label, unlock, effects } of pack.perks) {
    checkEntry('perk', id, label);
    checkEffects(id, effects);
    checkDeed(id, unlock);
  }
  const { powerSteps, referencePower, xpCurve, ceilings, giftPercent, ...growth } = pack.progression;
  if (powerSteps.length !== 11 || powerSteps.some((step, index) => step < (powerSteps[index - 1] ?? 1))) {
    problems.push('progression: powerSteps must be 11 values that never fall');
  }
  powerSteps.forEach((step) => {
    checkInteger('progression', 'a power step', step, 1);
  });
  checkInteger('progression', 'referencePower', referencePower, 1);
  checkInteger('progression', 'base of xpCurve', xpCurve.base, 1);
  checkInteger('progression', 'perPoint of xpCurve', xpCurve.perPoint, 0);
  checkInteger('progression', 'squareDivisor of xpCurve', xpCurve.squareDivisor, 1);
  for (const field of ['startStat', 'startSkill', 'talent'] as const) {
    checkRange(`progression ${field}`, growth[field]);
  }
  if (ceilings.length === 0) {
    problems.push('progression: there are no ceilings');
  }
  for (const ceiling of ceilings) {
    checkRange('progression ceilings', ceiling);
    checkInteger('progression ceilings', 'weight', ceiling.weight, 1);
  }
  checkInteger('progression', 'giftPercent', giftPercent, 0);
  if (giftPercent > 100) {
    problems.push('progression: giftPercent is above 100');
  }
  checkTraining('progression', growth.teacherTraining);

  const earlierWithRole = new Set<string>();
  for (const { id, name, traits, routineId, skills: known, role } of pack.cast) {
    for (const [skillId, value] of Object.entries(known)) {
      checkKnown(id, skillIds, skillId);
      checkTier(id, skillId, value, 1);
    }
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
