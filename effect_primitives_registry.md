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
