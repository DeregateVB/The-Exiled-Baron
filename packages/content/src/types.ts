/** Permanent content ID. Never rename or reuse one: saves will refer to it. */
export type ActivityId = `activity.${string}`;

/** Permanent content ID, under the same rules as ActivityId. */
export type ItemId = `item.${string}`;

/** All numbers are integers. Durations are in simulation ticks. */
export interface ActivityDef {
  readonly id: ActivityId;
  readonly label: string;
  readonly minTicks: number;
  readonly maxTicks: number;
  /** Relative chance of being chosen, before any priority bonus. */
  readonly weight: number;
  /** Extra weight when the work priority is at 100; scales down linearly to 0. */
  readonly workPriorityWeight: number;
}

export interface ItemDef {
  readonly id: ItemId;
  readonly label: string;
}

export interface ContentPack {
  readonly activities: readonly ActivityDef[];
  readonly items: readonly ItemDef[];
}
