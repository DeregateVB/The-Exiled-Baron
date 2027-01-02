import type { ActivityId, ContentPack, DungeonId, ItemId, JobId, RecipeId } from '@exiled-baron/content';
import type {
  Command,
  CommandRejection,
  DistrictReport,
  EconomyReport,
  EventReport,
  ExpeditionReport,
  SkippedBackup,
} from '@exiled-baron/sim';
import type { Persistence } from '../platform/persistent-storage.ts';
import type {
  BlockedReason,
  ImportRejection,
  SavingStatus,
  SimEvent,
  WorldOrigin,
} from '../protocol.ts';
import { createDistrictText, wearWord } from './district-text.ts';
import { caravanDeals } from './market-text.ts';
import { coins, listNames } from './words.ts';

/** Turns simulation data into the words on the desk. No DOM, so it can be tested anywhere. */
export interface Formatter {
  gameTime(tick: number): string;
  person(id: number): string;
  activity(id: ActivityId | null): string;
  /** Empty for people without a role. */
  job(id: JobId | null): string;
  dungeon(id: DungeonId): string;
  recipe(id: RecipeId): string;
  /** "2 Hide and 1 Rough ore". Empty if there is nothing. */
  goods(stock: Readonly<Record<ItemId, number>>): string;
  event(event: TickerEvent): string;
  saving(status: SavingStatus): string;
}

export type TickerEvent = Exclude<SimEvent, { type: 'ready' }>;

export function createFormatter(
  content: ContentPack,
  ticksPerSecond: number,
  nameOf: (personId: number) => string | null,
): Formatter {
  const labels = new Map(content.activities.map(({ id, label }) => [id, label]));
  const jobLabels = new Map(content.jobs.map(({ id, label }) => [id, label]));

  const itemLabels = new Map(content.items.map(({ id, label }) => [id, label]));
  const dungeonLabels = new Map(content.dungeons.map(({ id, label }) => [id, label]));

  const recipeById = new Map(content.recipes.map((recipe) => [recipe.id, recipe]));

  const economy = (report: EconomyReport): string => {
    if (report.type === 'caravan') {
      return `The caravan came and ${caravanDeals(report.visit, formatter)}`;
    }
    const person = formatter.person(report.personId);
    const recipe = recipeById.get(report.recipeId);
    if (report.type === 'craftSkipped' || !recipe) {
      return `${person} ran out of materials for ${formatter.recipe(report.recipeId)}`;
    }
    const goods = (entries: typeof recipe.inputs): string =>
      formatter.goods(Object.fromEntries(entries.map(({ itemId, quantity }) => [itemId, quantity])));
    return recipe.kind === 'craft'
      ? `${person} made ${goods(recipe.outputs)}`
      : `${person} took ${goods(recipe.inputs)} apart for ${goods(recipe.outputs)}`;
  };

  const district = createDistrictText(content);

  const villageNews = (report: DistrictReport | EventReport): string => {
    switch (report.type) {
      case 'built':
        return `${district.building(report.buildingId)} finished on plot ${report.plotId}`;
      case 'upgraded':
        return `${district.building(report.buildingId)} on plot ${report.plotId} reached level ${report.level}`;
      case 'installed':
        return `${district.module(report.moduleId)} installed in the ${district.building(report.buildingId)} on plot ${report.plotId}${report.replacedId === null ? '' : `, in place of ${district.module(report.replacedId)}${salvaged(report.salvage)}`}`;
      case 'removed':
        return `${district.module(report.moduleId)} taken out of the ${district.building(report.buildingId)} on plot ${report.plotId}${salvaged(report.salvage)}`;
      case 'worksStopped':
        return `The works on the ${district.building(report.buildingId)} stopped, because ${formatter.person(report.personId)} is no longer in charge. What was not spent came back`;
      case 'unpaid':
        return `No coins for the upkeep of the ${district.building(report.buildingId)} on plot ${report.plotId}: ${wearWord(report.wear)}`;
      case 'tierChanged': {
        const rank = (id: string): number => content.tiers.findIndex((tier) => tier.id === id);
        const change = rank(report.to) > rank(report.from) ? 'grew into' : 'fell back to';
        return `The settlement ${change}: ${district.tier(report.to)}`;
      }
      case 'event':
        return eventNews(report);
    }
  };

  /** ". 1 Leather came back", or nothing. */
  const salvaged = (goods: Readonly<Record<ItemId, number>>): string => {
    const text = formatter.goods(goods);
    return text ? `. ${text} came back` : '';
  };

  /** Says what an event changed, whatever it is called. */
  const eventNews = ({ eventId, coins: gained, goodsLost, pressure, newcomer }: EventReport): string => {
    const event = content.events.find(({ id }) => id === eventId);
    const lost = formatter.goods(goodsLost);
    const place = event?.effect.id === 'raise_pressure' ? formatter.dungeon(event.effect.dungeonId) : '';
    const changes = [
      ...(newcomer ? [`${newcomer.name ?? `Person ${newcomer.id}`} came to live here`] : []),
      ...(gained > 0 ? [`${coins(gained)} for the treasury`] : []),
      ...(lost ? [`${lost} gone`] : []),
      ...(pressure > 0 ? [`pressure of ${place} up by ${pressure}`] : []),
    ];
    return `${event?.label ?? eventId}: ${listNames(changes)}`;
  };

  const order = (command: Command): string => {
    switch (command.type) {
      case 'setWorkPriority':
        return `Work priority is now ${command.value}`;
      case 'appoint':
        return `You appointed ${formatter.person(command.personId)} as ${formatter.job(command.jobId)}`;
      case 'dismiss':
        return `You dismissed ${formatter.person(command.personId)}`;
      case 'updateMandate':
        return `You changed the mandate of ${formatter.person(command.personId)}`;
      case 'postBounty':
        return `You posted a bounty of ${coins(command.reward)} for ${formatter.dungeon(command.dungeonId)}`;
      case 'cancelBounty':
        return `You cancelled bounty ${command.bountyId}`;
      case 'setZone':
        return `You zoned plot ${command.plotId}: ${district.zone(command.zoneId)}`;
      case 'queueBuild':
        return `You ordered a building on plot ${command.plotId}: ${district.building(command.buildingId)}`;
      case 'queueUpgrade':
        return `You put ${formatter.person(command.personId)} in charge of raising the building on plot ${command.plotId}`;
      case 'queueModule':
        return `You put ${formatter.person(command.personId)} in charge of a module on plot ${command.plotId}: ${district.module(command.moduleId)}`;
      case 'queueSwap':
        return `You put ${formatter.person(command.personId)} in charge of a module on plot ${command.plotId}: ${district.module(command.moduleId)} in place of ${district.module(command.replacesId)}`;
      case 'queueRemoval':
        return `You put ${formatter.person(command.personId)} in charge of taking a module out on plot ${command.plotId}: ${district.module(command.moduleId)}`;
      case 'cancelBuild':
        return `You cancelled the works on plot ${command.plotId}`;
    }
  };

  const expedition = (report: ExpeditionReport): string => {
    const party = listNames(report.partyIds.map(formatter.person));
    const place = formatter.dungeon(report.dungeonId);
    if (report.type === 'departed') {
      return `${party} set out for ${place}`;
    }
    const victim = report.victimId === null ? '' : formatter.person(report.victimId);
    switch (report.outcome) {
      case 'success':
        return `${party} won at ${place}: ${coins(report.reward)} earned, ${formatter.goods(report.loot)} brought home`;
      case 'retreat':
        return `${party} retreated from ${place}`;
      case 'injury':
        return report.partyIds.length === 1
          ? `${victim} came back injured from ${place}`
          : `${party} turned back from ${place}, and ${victim} is injured`;
      case 'death':
        return `${victim} died at ${place}`;
    }
  };

  const formatter: Formatter = {
    gameTime(tick) {
      const total = Math.floor(tick / ticksPerSecond);
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor(total / 60) % 60;
      const seconds = String(total % 60).padStart(2, '0');
      return hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`;
    },
    // People beyond the starting cast have no names yet.
    person: (id) => nameOf(id) ?? `Person ${id}`,
    activity: (id) => (id === null ? 'Arriving' : (labels.get(id) ?? id)),
    job: (id) => (id === null ? '' : (jobLabels.get(id) ?? id)),
    dungeon: (id) => dungeonLabels.get(id) ?? id,
    recipe: (id) => recipeById.get(id)?.label ?? id,
    goods(stock) {
      // In the order of content, then anything that content no longer has.
      const ids = new Set([...content.items.map(({ id }) => id), ...(Object.keys(stock) as ItemId[])]);
      return listNames(
        [...ids]
          .filter((id) => (stock[id] ?? 0) > 0)
          .map((id) => `${stock[id]} ${itemLabels.get(id) ?? id}`),
      );
    },
    event(event) {
      switch (event.type) {
        case 'expedition':
          return `${formatter.gameTime(event.report.tick)} ${expedition(event.report)}`;
        case 'economy': {
          const { report } = event;
          const tick = report.type === 'caravan' ? report.visit.tick : report.tick;
          return `${formatter.gameTime(tick)} ${economy(report)}`;
        }
        case 'district':
          return `${formatter.gameTime(event.report.tick)} ${villageNews(event.report)}`;
        case 'activityChanged': {
          const change = `${formatter.activity(event.to)} (was ${formatter.activity(event.from)})`;
          return `${formatter.gameTime(event.tick)} ${formatter.person(event.personId)}: ${change}`;
        }
        case 'commandApplied':
          return `${formatter.gameTime(event.tick)} ${order(event.command)}`;
        case 'commandRejected':
          return `Order refused: ${REFUSALS[event.reason]}`;
      }
    },
    saving(status) {
      switch (status.state) {
        case 'saved':
          return `Backed up at ${formatter.gameTime(status.tick)}.`;
        case 'failed':
          return `The last backup failed: ${status.message}. Earlier backups are kept, and the game tries again. Export a copy to be safe.`;
        case 'unavailable':
          return `Nothing is saved during this visit: ${status.message}. Export a copy to keep this world.`;
      }
    },
  };
  return formatter;
}

export const REFUSALS: Record<CommandRejection, string> = {
  invalid_command: 'a value is missing or out of range',
  unknown_person: 'there is no such person',
  unknown_job: 'there is no such job',
  already_in_office: 'they already hold a job, so dismiss them first',
  no_office: 'they hold no job',
  person_dead: 'they are dead',
  unknown_dungeon: 'there is no such dungeon',
  insufficient_treasury: 'the treasury does not hold that many coins',
  unknown_bounty: 'that bounty is no longer there',
  bounty_active: 'a party is already away for that bounty',
  unknown_plot: 'there is no such plot',
  unknown_zone: 'there is no such zone',
  unknown_building: 'there is no such building',
  plot_occupied: 'something already stands or is planned on that plot',
  zone_mismatch: 'that building belongs in another zone',
  insufficient_stock: 'the goods it takes are not in store',
  no_project: 'nothing is being built on that plot',
  no_building: 'there is no building on that plot',
  works_underway: 'there are works on that building already',
  not_upgradable: 'that building has no higher level yet',
  max_level: 'that building is at the highest level',
  unknown_module: 'there is no such module yet',
  module_mismatch: 'that module does not fit into that building',
  already_installed: 'that module is there already',
  not_installed: 'that module is not in the building',
  no_free_slot: 'the building has no free slot for a module',
  wrong_job: 'their job does not cover that',
  person_away: 'they are away on an expedition',
  rank_too_low: 'their skill is too low for it',
  staff_refused: 'they do not want to do it',
  over_budget_cap: 'it costs more than they may still spend today',
};

const REJECTIONS: Record<ImportRejection, string> = {
  'not-a-save': 'it is not an Exiled Baron save',
  'newer-version': 'it comes from a newer version of the game',
  'checksum-mismatch': 'it is damaged',
  'invalid-data': 'its contents are not valid',
  'backup-failed': 'the current world could not be backed up first',
};

export function importRejected(reason: ImportRejection): string {
  return `The file was not imported: ${REJECTIONS[reason]}.`;
}

/** Said once when a world starts. Null if there is nothing to say. */
export function worldStarted(
  origin: WorldOrigin,
  skipped: readonly SkippedBackup[],
): string | null {
  switch (origin) {
    case 'new':
      return null;
    case 'import':
      return 'The file was imported. Press Play to go on.';
    case 'backup':
      return skipped.length === 0
        ? 'Continued from the newest backup. Press Play to go on.'
        : `Continued from an older backup, because newer ones could not be loaded: ${listSkipped(skipped)}. Press Play to go on.`;
  }
}

export function blocked(reason: BlockedReason): { readonly text: string; readonly action: string } {
  switch (reason.type) {
    case 'openElsewhere':
      return {
        text: 'The game is open in another tab. It continues here when that tab closes. If that tab is gone or no longer responds, play here instead.',
        action: 'Play here instead',
      };
    case 'noLoadableBackup':
      return {
        text: `None of your backups can be loaded: ${listSkipped(reason.skipped)}. Nothing has been changed. Import an exported save, or start a new world, which replaces these backups over time.`,
        action: 'Start a new world',
      };
  }
}

export function persistence(result: Persistence): string {
  return result === 'granted'
    ? 'The browser keeps your backups until you delete them.'
    : 'The browser may delete your backups, for example when space runs low. Export a copy to be safe.';
}

function listSkipped(skipped: readonly SkippedBackup[]): string {
  return skipped.map(({ key, reason }) => `${key} (${REJECTIONS[reason]})`).join(', ');
}
