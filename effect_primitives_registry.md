# Effect Registry

Canonical, reusable effect primitives for content-as-data entries. New mechanics should extend this registry instead of adding `if (itemId === ...)` branches in engine code.

## Planned Core Primitives (Step 0+)
| ID | Description | Parameters | Status |
| :--- | :--- | :--- | :--- |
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
| `build_project` | Adds a tick of work to the oldest building project in every tick. Only offered while there is one and fewer than 3 people build. The field `effect` of activities | none | Active (Batch 9) |
| `heat` | Changes the land value, noise and hazard of a plot. Zones count on their own plot, buildings also with half on the plots next to it. A field of zones, and for each level in the `levelTable` of buildings | `landValue`, `noise`, `hazard` (may be negative) | Active (Batch 9) |
| `beds` | How many people can live in a building. For each level in the `levelTable` of buildings | count | Active (Batch 9) |
| `welcome_newcomer` | Someone new arrives, if there is a free bed and the tier allows it. The field `effect` of events | none | Active (Batch 9) |
| `tax_purses` | Moves a share of every living person's purse to the treasury. The field `effect` of events | `percent` | Active (Batch 9) |
| `mint_toll` | Creates coins in the treasury, more with a higher land value along the roads, and raises `moneyIssued`. The field `effect` of events | `coins`, `landValuePerCoin` | Active (Batch 9) |
| `lose_stock` | Takes some units of one of these goods, never more than there are. The field `effect` of events | `itemIds`, `maxQuantity` | Active (Batch 9) |
| `raise_pressure` | Raises the pressure of a dungeon, up to its `maxPressure`. The field `effect` of events | `dungeonId`, `points` | Active (Batch 9) |
| `injured_score` | Points for or against an activity while someone is injured. The field `injuredScore` of activities | points | Active (Batch 7) |
| `readiness` | Adds to the strength of whoever holds the job. A field of jobs | points | Active (Batch 7) |
| `craft_tier` | How skilled the holder of a job is. Recipes ask for at least their `minTier`. The field `craftTier` of jobs | points from 0 to 999 | Active (Batch 8) |
| `training` | Experience for finishing something. A field of activities, jobs, recipes, dungeons and the caravan | experience per `statId` or `skillId` | Active (Batch 10) |
| `modify_stat` | Flat or percentage change to a stat, a skill or a derived stat. All flat changes count before all percentages. In `effects` of traits, gifts and perks | `statId`, `mode` (`flat`/`pct`), `value`, `when` (a condition or null) | Active (Batch 10) |
| `skill_gain` | More or less experience, for values below a limit. In `effects` | `percent`, `belowValue` | Active (Batch 10) |
| `modify_ceiling` | Raises or lowers how far someone can get. In `effects` | `points` | Active (Batch 10) |
| `on_fatal` | Turns a death into the worst injury, and then not again for a while. In `effects` | `cooldownTicks` | Active (Batch 10) |
| `peer_feeling` | Changes what others feel after every talk with this person. In `effects` | `points` | Active (Batch 10) |
| `perk_unlock` | Gives a perk for good once someone has done something often enough. The field `unlock` of perks | `deed`, `count` | Active (Batch 10) |
| `gift_reveal` | Brings a hidden gift to light. The field `reveal` of gifts; null if only the effect itself can show it | `deed`, `count` | Active (Batch 10) |
| `loot_table` | Each member of a successful party draws one entry by weight, which goes to the village stock. A field of dungeons | `itemId`, `minQty`, `maxQty`, `weight` | Active (Batch 7) |
| `module_slots` | How many modules fit into a building. For each level in the `levelTable` of buildings | count | Active (Batch 12) |
| `upkeep` | Coins per day that leave the world for a building. Without them it gains wear. For each level in the `levelTable` of buildings, and in `play` of modules | coins | Active (Batch 12) |
| `appeal` | Points for or against taking charge of an upgrade or a module. In `upgrade` of buildings and `play` of modules | points per `traitId` | Active (Batch 12) |
| `salvage` | Half the `stockCost` of a module, rounded up, comes back when it is removed or replaced. Follows from `play` of modules, no field of its own | none | Active (Batch 13) |
| `extra_relief` | Takes more off a need in every tick of an activity that relieves it. In `effects` of buildings and modules | `activityId`, `needId`, `points` | Active (Batch 12) |
| `vigilance` | `lose_stock` takes fewer units, or more if negative, but at least one. In `effects` of buildings and modules | `points` | Active (Batch 12) |
| `quarrel_chance` | Changes the chance that a talk ends in a quarrel. In `effects` of buildings and modules | `percent` (points) | Active (Batch 12) |
| `settle_quarrels` | Quarrels hurt feelings less, but may injure someone. In `effects` of buildings and modules | `feelingPercent`, `injuryPercent`, `injuredTicks` | Active (Batch 12) |
| `extra_loot` | Every successful expedition brings more of an item. In `effects` of buildings and modules | `itemId`, `quantity` | Active (Batch 12) |
| `extra_output` | Finishing a recipe may give back something that went into it, never as much as it took. In `effects` of buildings and modules | `recipeId`, `itemId`, `quantity`, `percent` (chance) | Active (Batch 12) |
| `strict_audit` | Skimming is noticed more often, and being caught costs more loyalty. In `effects` of buildings and modules | `percent`, `loyalty` | Active (Batch 12) |
| `drill` | A finished shift teaches holders of some jobs more while their skill is below a value. While nobody in the village has reached it, they think dungeons easier than they are. In `effects` of buildings and modules | `jobIds`, `training`, `belowValue`, `unguidedNerve` | Active (Batch 12) |

Buildings and modules also use `activity_scores` and `heat`. Their effects are added up by `packages/sim/src/building-effects.ts`, which leaves out ruins and buildings with works on them.

Conditions for `when`: `in_dungeon` (`dungeonId`), `ally_harmed` (`ticks`: a friend or someone of their party was injured or died that recently) and `towards_stranger` (the other person is not a friend). New perks, gifts and traits need only an entry in content, as long as these effects and conditions are enough.

Traits, jobs and mandates steer hiring and skimming through the points of `activity_scores`. `trait.greedy` is nothing but scores for `activity.skim` and `activity.muster`. The points for loyalty and risk tolerance are constants in `packages/sim/src/mind-system.ts`.

## Status Hooks (data only, Batch 14)
What entries of List 2 may put on people (`packages/content/src/list-2/statuses.ts`). Nothing applies them yet: numbers, durations and the one shared resolver are planned for Batch B of List 2. That resolver must not ask for a certain ID either.

| ID | Meaning | Trigger |
| :--- | :--- | :--- |
| `status.bleed` | An open wound that costs health until someone closes it. | `each_tick` |
| `status.blind` | Sees little, so attacks miss and dangers go unnoticed. | `on_attack` |
| `status.burn` | Fire that keeps hurting until it is put out. | `each_tick` |
| `status.charm` | Takes the side of whoever cast it. | `before_action` |
| `status.chilled` | Stiff with cold, so everything takes longer. | `before_action` |
| `status.confusion` | Mistakes friends for foes and the wrong way for the right one. | `before_action` |
| `status.corrode` | Eats into armor, so it protects less with every hit. | `on_hit_taken` |
| `status.curse` | A hex that weakens blessings and other help. | `on_aid` |
| `status.disease` | An illness that spreads to people nearby. | `on_contact` |
| `status.exhaust` | Drains stamina, so strength gives out early. | `each_tick` |
| `status.fear` | Loses nerve and may run instead of acting. | `before_action` |
| `status.immobilize` | Held in place: can act, but neither move nor retreat. | `on_move` |
| `status.paralyze` | Muscles lock up, so an action may fail. | `before_action` |
| `status.petrify` | Turns to stone and can do nothing until freed. | `before_action` |
| `status.poison` | Venom that costs health until it is treated. | `each_tick` |
| `status.rot` | Decaying flesh, so healing does less. | `on_heal` |
| `status.silence` | Can neither cast spells nor call out orders. | `on_cast` |
| `status.sleep` | Does nothing until something wakes them. | `before_action` |
| `status.slow` | Moves slowly and falls behind the others. | `on_move` |
| `status.stun` | Dazed, and loses an action. | `before_action` |

## Entries Without Primitives
Modules that are not `active` and planned entries have no primitives yet: their `effect` and `tradeOff` are words. Whoever makes one playable gives it primitives from this registry. The same goes for everything in List 2.
