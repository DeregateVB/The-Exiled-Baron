import type { BuildingId, ContentPack } from '@exiled-baron/content';
import { type BalanceRun, costlyBuildings, type Player } from './balance.ts';

export interface PlayedRun {
  readonly player: Player;
  readonly seed: number;
  readonly without: BuildingId | null;
  readonly run: BalanceRun;
}

const MAX_MISSED_PERCENT = 5;
const MAX_UPKEEP_PERCENT = 25;
const GOAL_LEVEL = 3;

const MEASURES = {
  'longing for company': (r) => r.loneliness,
  'expeditions per day': (r) => r.departures / r.days,
  'quarrels per 100 talks': (r) => (r.quarrels * 100) / Math.max(r.talks, 1),
  'goods lost per poaching': (r) => r.goodsPoached / Math.max(r.poachings, 1),
  'goods lost per day': (r) => r.goodsPoached / r.days,
  'hides per win': (r) => r.hides / Math.max(r.wins, 1),
  'average hazard': (r) => r.hazard,
  'people at the end': (r) => r.population,
  'income per day': (r) => r.income / r.days,
} as const satisfies Record<string, (run: BalanceRun) => number>;
type Measure = keyof typeof MEASURES;

/** Which measures each building should move, and where to. 1 is up, -1 is down. */
const EXPECTED: Readonly<Record<BuildingId, readonly (readonly ['benefit' | 'drawback', Measure, 1 | -1])[]>> = {
  'building.barracks': [
    ['benefit', 'goods lost per poaching', -1],
    ['drawback', 'quarrels per 100 talks', 1],
  ],
  'building.dismantle_yard': [
    ['benefit', 'hides per win', 1],
    ['drawback', 'average hazard', 1],
  ],
  'building.tavern': [
    ['benefit', 'longing for company', -1],
    ['benefit', 'expeditions per day', 1],
    ['drawback', 'quarrels per 100 talks', 1],
    ['drawback', 'goods lost per poaching', 1],
  ],
};

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1);
const sumBy = (runs: readonly BalanceRun[], valueOf: (run: BalanceRun) => number): number => runs.reduce((sum, run) => sum + valueOf(run), 0);

/** What the runs say about each target, and the numbers behind it. */
export function summarize(content: ContentPack, played: readonly PlayedRun[]): string[] {
  const lines: string[] = [];
  const verdict = (isMet: boolean, text: string): void => {
    lines.push(`  ${isMet ? 'MET   ' : 'MISSED'} ${text}`);
  };
  const costly = costlyBuildings(content);
  const label = (id: string): string => content.buildings.find((building) => building.id === id)?.label ?? id;
  for (const player of ['careful', 'spender'] as const) {
    const runsWithout = (without: BuildingId | null): BalanceRun[] =>
      played.filter((entry) => entry.player === player && entry.without === without).map(({ run }) => run);
    const all = runsWithout(null);
    const missed = (sumBy(all, (r) => r.missed) * 100) / Math.max(sumBy(all, (r) => r.payments), 1);
    const ruins = sumBy(all, (r) => r.ruins);
    const share = (sumBy(all, (r) => r.upkeepDue) * 100) / Math.max(sumBy(all, (r) => r.income), 1);
    lines.push(`Player: ${player} (${all.length} seeds, ${all[0]?.days ?? 0} days)`);
    if (player === 'careful') {
      verdict(ruins === 0 && missed <= MAX_MISSED_PERCENT, `no ruins and at most ${MAX_MISSED_PERCENT}% missed upkeep: ${ruins} ruins, ${missed.toFixed(1)}% missed`);
    } else {
      lines.push(`         for comparison: ${ruins} ruins, ${missed.toFixed(1)}% missed upkeep`);
    }
    verdict(share < MAX_UPKEEP_PERCENT, `upkeep below ${MAX_UPKEEP_PERCENT}% of income: ${share.toFixed(1)}%`);
    for (const id of costly) {
      const without = runsWithout(id);
      const levels = content.buildings.find((building) => building.id === id)?.upgrade?.steps.map(({ minSkill }) => minSkill) ?? [];
      const days = all.flatMap(({ reached }) => reached[`${id} ${GOAL_LEVEL}`] ?? []);
      lines.push(`${label(id)}:`);
      verdict(
        days.length * 2 >= all.length,
        `level ${GOAL_LEVEL} in half of the runs: ${days.length} of ${all.length}${days.length > 0 ? `, on day ${days.join(', ')}` : ''}; skill at the end ${all.map(({ skill }) => skill[id] ?? 0).join(', ')}, levels ask for ${levels.join(', ')}`,
      );
      for (const [kind, measure, direction] of EXPECTED[id] ?? []) {
        const valueOf = MEASURES[measure];
        const [withIt, withoutIt] = [mean(all.map(valueOf)), mean(without.map(valueOf))];
        const agree = all.filter((run, index) => {
          const other = without[index];
          return other && (valueOf(run) - valueOf(other)) * direction > 0;
        }).length;
        verdict((withIt - withoutIt) * direction > 0, `${kind}, ${measure} ${direction > 0 ? 'up' : 'down'}: ${withoutIt.toFixed(2)} without, ${withIt.toFixed(2)} with (${agree} of ${all.length} seeds)`);
      }
      const others = (['goods lost per day', 'people at the end', 'income per day'] as const).map(
        (measure) => `${measure} ${mean(without.map(MEASURES[measure])).toFixed(2)} without, ${mean(all.map(MEASURES[measure])).toFixed(2)} with`,
      );
      lines.push(`         also: ${others.join('; ')}`);
    }
    const fitted = content.modules.flatMap(({ id, play }) => (play ? [`${id} ${all.filter(({ modules }) => modules[id] !== undefined).length}`] : []));
    lines.push(`Modules, installed in so many runs: ${fitted.join(', ')}`, `Hashes: ${all.map(({ hash }) => hash).join(' ')}`, '');
  }
  return lines;
}
