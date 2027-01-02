import type { ContentPack, MandateScope, RiskTolerance } from '@exiled-baron/content';
import type { CraftOption, Memory, Reason, Refusal } from '@exiled-baron/sim';
import type { PersonDetail, PersonSnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';
import { coins, listNames } from './words.ts';

/** Everything the inspector says about one person. Lists are ready to show line by line. */
export interface InspectorText {
  readonly name: string;
  readonly activity: string;
  readonly reasons: readonly string[];
  /** Empty if they refused no bounty. */
  readonly refusal: readonly string[];
  /** Empty if nobody with their job can make anything. */
  readonly crafting: readonly string[];
  readonly needs: readonly string[];
  readonly character: readonly string[];
  readonly office: readonly string[];
  readonly relationships: readonly string[];
  readonly memories: readonly string[];
}

const NEED_PER_PERCENT = 100;

export const RISKS: Record<RiskTolerance, string> = { 0: 'cautious', 1: 'balanced', 2: 'bold' };

export const MANDATES: Record<MandateScope, string> = {
  village: 'the whole village',
  crew: 'their crew',
  self: 'their own work',
};

/** Turns codes and points into words. No DOM, so it can be tested anywhere. */
export function createInspectorText(
  content: ContentPack,
  format: Formatter,
): (detail: PersonDetail, person: PersonSnapshot) => InspectorText {
  const labels = new Map<string, string>(
    [
      ...content.needs,
      ...content.traits,
      ...content.jobs,
      ...content.routines,
      ...content.dungeons,
      ...content.recipes,
      ...content.items,
    ].map(({ id, label }) => [id, label]),
  );
  // Content may have changed since; then the ID still says something.
  const label = (id: string | null): string => (id === null ? 'unknown' : (labels.get(id) ?? id));
  const personOrYou = (id: number | null): string => (id === null ? 'you' : format.person(id));

  const reason = ({ code, contentId, personId, points }: Reason): string => {
    const other = personOrYou(personId);
    switch (code) {
      case 'allegiance':
        return points > 0 ? `Loyal to ${other}` : `Little loyalty to ${other}`;
      case 'base':
        return 'Always an option';
      case 'company':
        return points > 0 ? `Likes ${other}` : `Does not like ${other}`;
      case 'crowded':
        return 'Others are building already';
      case 'danger':
        return points > 0
          ? `Feels up to ${label(contentId)}`
          : `Afraid of ${label(contentId)}`;
      case 'demand':
        return points > 0
          ? `The village lacks ${label(contentId)}`
          : `The village has plenty of ${label(contentId)}`;
      case 'duty':
        return `Duty as ${label(contentId)}`;
      case 'injured':
        return 'Is injured';
      case 'loyalty':
        return points > 0 ? `Little loyalty to ${other}` : `Loyal to ${other}`;
      case 'mandate':
        return points > 0 ? 'Bold mandate' : 'Cautious mandate';
      case 'margin':
        return points > 0
          ? `${label(contentId)} adds value at today\u2019s prices`
          : `${label(contentId)} loses value at today\u2019s prices`;
      case 'need':
        return `Need: ${label(contentId)}`;
      case 'recent_ally_death':
        return `Mourns ${other}`;
      case 'recent_ally_injury':
        return `Saw ${other} come home injured`;
      case 'recent_caught':
        return 'Was caught skimming recently';
      case 'recent_injury':
        return 'Was injured recently';
      case 'recent_no_party':
        return 'Waited in vain for a party recently';
      case 'recent_quarrel':
        return `Quarrelled with ${other} recently`;
      case 'recent_retreat':
        return 'Had to retreat recently';
      case 'recent_talk':
        return `Talked with ${other} recently`;
      case 'recent_win':
        return 'Won an expedition recently';
      case 'reward':
        return 'Reward for their purse';
      case 'routine':
        return `Routine: ${label(contentId)}`;
      case 'supply':
        return points > 0
          ? `There is plenty of ${label(contentId)} to use`
          : `There is little ${label(contentId)} to use`;
      case 'trait':
        return `Trait: ${label(contentId)}`;
      case 'work_priority':
        return 'Your work priority';
    }
  };

  const explain = (entry: Reason): string => `${signed(entry.points)} ${reason(entry)}`;

  const memory = ({ tick, code, personId }: Memory): string => {
    const other = personOrYou(personId);
    const text = {
      ally_died: `Lost ${other} on an expedition`,
      appointed: `Appointed by ${other}`,
      arrived: 'Came to live here',
      caught_skimming: `Caught skimming by ${other}`,
      died: 'Died on an expedition',
      dismissed: `Dismissed by ${other}`,
      expedition_retreated: 'Retreated from an expedition',
      expedition_won: 'Won an expedition',
      friend_injured: `${other} was injured on an expedition`,
      good_talk: `Good talk with ${other}`,
      injured: 'Was injured on an expedition',
      materials_gone: 'Ran out of materials at the last moment',
      party_not_formed: 'Volunteered, but no party formed',
      patron_died: `${other} died and is no longer their patron`,
      patron_lost: `${other} lost their job and is no longer their patron`,
      quarrel: `Quarrel with ${other}`,
      role_ended: 'Their job no longer exists',
      skimmed: `Skimmed coins from ${other}`,
      unpaid: `Got no wage from ${other}`,
    }[code];
    return `${format.gameTime(tick)} ${text}`;
  };

  const craftLine = ({ recipeId, blockedBy }: CraftOption): string =>
    `${label(recipeId)}: ${blockedBy === null ? 'can start' : CRAFT_BLOCKS[blockedBy]}`;

  const refusal = ({ tick, bountyId, points, chosenPoints, reasons }: Refusal): string[] => [
    `${format.gameTime(tick)} Bounty ${bountyId} was worth ${plain(points)} points to them, what they did instead ${plain(chosenPoints)}`,
    ...reasons.map(explain),
  ];

  const office = ({ appointment, patrons, appointeeIds, purse }: PersonDetail): string[] => {
    const ownCoins = purse > 0 ? [`Purse: ${coins(purse)}`] : [];
    if (!appointment) {
      return ['Holds no role', ...ownCoins];
    }
    // From the player down to this person.
    const chain = [...patrons].reverse().concat(appointment);
    const lines = chain.map(
      ({ personId, jobId, appointedById }) =>
        `${appointedById === null ? 'You' : format.person(appointedById)} appointed ${format.person(personId)} as ${label(jobId)}`,
    );
    lines.push(
      `In office since ${format.gameTime(appointment.appointedAtTick)}, ${stepsFromYou(appointment.appointmentDepth)}`,
      `Mandate: ${MANDATES[appointment.mandateScope]}, ${RISKS[appointment.riskTolerance]}`,
      `Budget today: ${appointment.budgetSpent} of ${coins(appointment.budgetCap)} spent`,
      `Loyalty to ${personOrYou(appointment.appointedById)}: ${appointment.loyalty} of 100`,
      ...ownCoins,
    );
    if (appointeeIds.length > 0) {
      lines.push(`Has appointed ${listNames(appointeeIds.map(format.person))}`);
    }
    return lines;
  };

  return (detail, person) => {
    const activity = person.alive ? format.activity(person.activityId) : 'Dead';
    const recipe = person.recipeId === null ? '' : `: ${label(person.recipeId)}`;
    const company =
      detail.companionId === null ? '' : ` with ${format.person(detail.companionId)}`;
    const health =
      detail.injuredTicks > 0 ? `, injured for another ${format.gameTime(detail.injuredTicks)}` : '';
    return {
      name: format.person(person.id),
      activity: `${activity}${recipe}${company}${health}`,
      reasons: orNone(
        detail.reasons.map(explain),
        person.alive ? 'No reasons recorded before the next decision' : 'None any more',
      ),
      refusal: detail.lastRefusal ? refusal(detail.lastRefusal) : [],
      // Without the right job there is one reason for everything, so it takes one line.
      crafting: detail.crafting.every(({ blockedBy }) => blockedBy === 'wrong_job')
        ? person.alive
          ? ['Their job does not include crafting']
          : []
        : detail.crafting.map(craftLine),
      needs: orNone(
        content.needs.map(
          ({ id }) => `${label(id)}: ${Math.floor((detail.needs[id] ?? 0) / NEED_PER_PERCENT)}%`,
        ),
        'None',
      ),
      character: [
        `Traits: ${detail.traits.map(label).join(', ') || 'none'}`,
        `Routine: ${detail.routineId === null ? 'none' : label(detail.routineId)}`,
      ],
      office: office(detail),
      relationships: orNone(
        [...detail.relationships]
          .sort((a, b) => b.feeling - a.feeling || a.personId - b.personId)
          .map(
            ({ personId, feeling }) =>
              `${format.person(personId)}: ${feelingWord(feeling)} (${signed(feeling)})`,
          ),
        'Has not got to know anyone yet',
      ),
      memories: orNone([...detail.memories].reverse().map(memory), 'Nothing worth remembering yet'),
    };
  };
}

const CRAFT_BLOCKS: Record<NonNullable<CraftOption['blockedBy']>, string> = {
  wrong_job: 'not part of their job',
  tier_too_low: 'their job is not skilled enough',
  no_materials: 'materials are missing',
};

function orNone(lines: readonly string[], none: string): readonly string[] {
  return lines.length > 0 ? lines : [none];
}

function stepsFromYou(depth: number): string {
  if (depth === 0) {
    return 'appointed by you directly';
  }
  return `${depth} ${depth === 1 ? 'step' : 'steps'} below your own appointee`;
}

/** With a real minus sign, and no plus. */
function plain(points: number): string {
  return points < 0 ? `\u2212${-points}` : String(points);
}

function signed(points: number): string {
  return points > 0 ? `+${points}` : plain(points);
}

function feelingWord(feeling: number): string {
  if (feeling >= 50) {
    return 'close';
  }
  if (feeling >= 15) {
    return 'friendly';
  }
  if (feeling > -15) {
    return 'neutral';
  }
  return feeling > -50 ? 'cool' : 'hostile';
}
