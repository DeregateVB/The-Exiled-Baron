# Effect Registry

Canonical, reusable effect primitives for content-as-data entries. New mechanics should extend this registry instead of adding `if (itemId === ...)` branches in engine code.

## Planned Core Primitives (Step 0+)
| ID | Description | Parameters | Status |
| :--- | :--- | :--- | :--- |
| `modify_stat` | Flat or percentage modifier to a numeric stat | `statId`, `mode` (`flat`/`pct`), `value` | Planned |
| `on_hit` | Trigger another effect on attack resolution | `chance`, `effectId` | Planned |
| `consume_on_use` | Decrement integer stock/charge on activation | `amount` | Planned |
| `cooldown` | Gate repeat activation by tick count | `ticks` | Planned |
| `cost` | Require integer currency/item payment | `resourceId`, `amount` | Planned |

## Active Primitives
| ID | Description | Parameters | Status |
| :--- | :--- | :--- | :--- |
| `activity_scores` | Points for or against an activity when someone decides what to do. Used by traits, jobs and routine blocks as the field `activityScores` | points per `activityId` | Active (Batch 5) |
| `relief` | Lowers a need in every tick of an activity. A field of activities | points per `needId` | Active (Batch 5) |
| `mint_coins` | Creates coins in the treasury when an activity is finished, and raises `moneyIssued` by the same amount. The field `effect` of activities | `coins` | Active (Batch 6) |
| `appoint_helper` | Finishing the activity gives its companion the job that the person's own job `appoints`. The field `effect` of activities that need company | none | Active (Batch 6) |
| `skim_coins` | Finishing the activity moves coins from the treasury to the person's purse, within their budget, unless it is noticed. The field `effect` of activities | `coins` (at most) | Active (Batch 6) |
| `join_party` | Volunteers for a bounty. Offered once per open bounty; the party leaves when it is complete, and finishing the activity means that it did not form. The field `effect` of activities | none | Active (Batch 7) |
| `be_away` | Marks the activity of a party that is away. Nobody can choose it, and the expedition decides how long it lasts. The field `effect` of activities | none | Active (Batch 7) |
| `run_recipe` | Finishing the activity turns goods from the village stock into others, as one of the recipes of this kind says. Offered once per recipe that the person can do; the recipe decides how long it takes. The field `effect` of activities | `kind` (`craft` or `dismantle`) | Active (Batch 8) |
| `injured_score` | Points for or against an activity while someone is injured. The field `injuredScore` of activities | points | Active (Batch 7) |
| `readiness` | Adds to the strength of whoever holds the job. A field of jobs | points | Active (Batch 7) |
| `craft_tier` | How skilled the holder of a job is. Recipes ask for at least their `minTier`. The field `craftTier` of jobs | points from 0 to 999 | Active (Batch 8) |
| `loot_table` | Each member of a successful party draws one entry by weight, which goes to the village stock. A field of dungeons | `itemId`, `minQty`, `maxQty`, `weight` | Active (Batch 7) |

Traits, jobs and mandates steer hiring and skimming through the points of `activity_scores`. `trait.greedy` is nothing but scores for `activity.skim` and `activity.muster`. The points for loyalty and risk tolerance are constants in `packages/sim/src/mind-system.ts`.
