import type { ContentPack, MandateScope, RiskTolerance } from '@exiled-baron/content';
import type { Memory, Reason } from '@exiled-baron/sim';
import type { PersonDetail, PersonSnapshot } from '../protocol.ts';
import type { Formatter } from './format.ts';

/** Everything the inspector says about one person. Lists are ready to show line by line. */
export interface InspectorText {
  readonly name: string;
  readonly activity: string;
  readonly reasons: readonly string[];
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
    [...content.needs, ...content.traits, ...content.jobs, ...content.routines].map(
      ({ id, label }) => [id, label],
    ),
  );
  // Content may have changed since; then the ID still says something.
  const label = (id: string | null): string => (id === null ? 'unknown' : (labels.get(id) ?? id));
  const personOrYou = (id: number | null): string => (id === null ? 'you' : format.person(id));

  const reason = ({ code, contentId, personId, points }: Reason): string => {
    const other = personOrYou(personId);
    switch (code) {
      case 'base':
        return 'Always an option';
      case 'company':
        return points > 0 ? `Likes ${other}` : `Does not like ${other}`;
      case 'duty':
        return `Duty as ${label(contentId)}`;
      case 'loyalty':
        return points > 0 ? `Little loyalty to ${other}` : `Loyal to ${other}`;
      case 'mandate':
        return points > 0 ? 'Bold mandate' : 'Cautious mandate';
      case 'need':
        return `Need: ${label(contentId)}`;
      case 'recent_caught':
        return 'Was caught skimming recently';
      case 'recent_quarrel':
        return `Quarrelled with ${other} recently`;
      case 'recent_talk':
        return `Talked with ${other} recently`;
      case 'routine':
        return `Routine: ${label(contentId)}`;
      case 'trait':
        return `Trait: ${label(contentId)}`;
      case 'work_priority':
        return 'Your work priority';
    }
  };

  const memory = ({ tick, code, personId }: Memory): string => {
    const other = personOrYou(personId);
    const text = {
      appointed: `Appointed by ${other}`,
      caught_skimming: `Caught skimming by ${other}`,
      dismissed: `Dismissed by ${other}`,
      good_talk: `Good talk with ${other}`,
      patron_lost: `${other} lost their job and is no longer their patron`,
      quarrel: `Quarrel with ${other}`,
      role_ended: 'Their job no longer exists',
      skimmed: `Skimmed coins from ${other}`,
      unpaid: `Got no wage from ${other}`,
    }[code];
    return `${format.gameTime(tick)} ${text}`;
  };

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
      lines.push(`Has appointed ${appointeeIds.map(format.person).join(' and ')}`);
    }
    return lines;
  };

  return (detail, person) => {
    const activity = format.activity(person.activityId);
    return {
      name: format.person(person.id),
      activity:
        detail.companionId === null ? activity : `${activity} with ${format.person(detail.companionId)}`,
      reasons: orNone(
        detail.reasons.map((entry) => `${signed(entry.points)} ${reason(entry)}`),
        'No reasons recorded before the next decision',
      ),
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

function coins(amount: number): string {
  return `${amount} ${amount === 1 ? 'coin' : 'coins'}`;
}

function orNone(lines: readonly string[], none: string): readonly string[] {
  return lines.length > 0 ? lines : [none];
}

function stepsFromYou(depth: number): string {
  if (depth === 0) {
    return 'appointed by you directly';
  }
  return `${depth} ${depth === 1 ? 'step' : 'steps'} below your own appointee`;
}

function signed(points: number): string {
  return points > 0 ? `+${points}` : points < 0 ? `\u2212${-points}` : '0';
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
