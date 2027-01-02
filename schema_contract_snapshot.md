# Schema & Contract Snapshot

High-level data contracts and invariants. Keep updated whenever a PR changes save formats, content schemas, or LOD boundaries.

## Save Format
- Current `SAVE_VERSION`: `8` (`packages/sim/src/migrations.ts`).
- A save is canonical JSON text (sorted keys, no spaces, integers only), so the same state always gives identical text:
  `{ "checksum", "data": { "pendingCommands", "world" }, "format": "exiled-baron-save", "version" }`
- `checksum` is the state hash of `{ version, data }` in canonical form, so reformatting a file does not break it. It detects damage; it is not protection against deliberate edits.
- Load order: format, version, checksum of the data as written, migrations, structure check, removed content. `SaveError.reason` is `not-a-save`, `newer-version`, `checksum-mismatch` or `invalid-data`.
- The structure check lists every field. It also refuses references to people who do not exist, a broken chain of office, bounties and parties that do not fit together, and plots and projects that do not. New state fails it until it is added there, which is the cue to raise the version.
- Saved: the world and commands still waiting. Not saved: leftover milliseconds, the pause state (a loaded game starts paused), expedition, economy and district reports, the heat of plots and the command log (a replay after loading starts from that save).

| Version | World state |
| :--- | :--- |
| 0 | Batch 1: `seed`, `tick`, `workPriority`, `people`, `rng`. Never released; kept as the first migration fixture. |
| 1 | Adds `treasury`, `moneyIssued` and `stock`. Migrated saves start at 0 coins and no stock. |
| 2 | Batch 5. People gain `name`, `companionId`, `needs`, `traits`, `routineId`, `reasons`, `memories`, `relationships`. Adds `appointments` and the random streams `mind` and `talk`. In migrated saves people 1 to 10 become the starting cast with its roles, appointed at the tick of the save; needs start at 0. Everything saved before is kept. |
| 3 | Batch 6. People gain `purse`, appointments gain `budgetCap`, `budgetSpent`, `riskTolerance` and `loyalty`. Adds the random stream `audit` and three kinds of waiting commands. Migrated roles get a budget of 12, 6 or 0 coins for the scope `village`, `crew` or `self`, risk 1 and loyalty 50; purses start empty. Everything saved before is kept. |
| 4 | Batch 7. People gain `alive`, `injuredTicks` and `lastRefusal`. Adds `dungeonPressure`, `bounties`, `nextBountyId`, `expeditions`, the random stream `expedition` and two kinds of waiting commands. In migrated saves everyone is alive and well, `dungeon.thornwald_cellar` has pressure 0, and there are no bounties. Everything saved before is kept. |
| 5 | Batch 8. People gain `recipeId`. Adds `marketPrice`, `priceHistory`, `caravanReserve`, `nextCaravanTick`, `lastCaravanVisit` and the random stream `caravan`. In migrated saves every item has its base price with one sample, nobody is crafting, and the caravan carries 0 coins and comes 2400 ticks after the save, so `moneyIssued` stays as it was. Everything saved before is kept. |
| 6 | Batch 9. Adds `plots`, `projects`, `tierId` and the random stream `events`, three kinds of waiting commands, the reason `crowded` and the memory `arrived`. Migrated saves get the 20 plots of a new world with a longhouse on plot 8, no projects and `tier.hamlet`. No coins or goods change, and everything saved before is kept. |
| 7 | Batch 10. People gain `level`, `stats`, `skills`, `potential`, `giftId`, `giftRevealed`, `fatalReadyTick`, `perkIds`, `deeds`, `joinedTick`, `diedTick` and `lastJobId`, expeditions gain `omen`. Adds `nextPersonId`, `archive`, `chronicle`, `bestSkill` and the random stream `progression`. In migrated saves stats, skills, ceilings and gifts come from the seed, with better skills for the job someone holds. Nobody has perks, and the chronicle and the archive start empty. `joinedTick` and `diedTick` come from memories; without one, `joinedTick` is null and `diedTick` is the tick of the save. Those who died long ago are archived on the first tick after loading. Everything saved before is kept. |
| 8 | Batch 11. Plots gain `level` and `moduleIds`. In migrated saves every plot has level 1 and no modules. Everything saved before is kept. |

- Migration rule: Every version bump ships a migration + test using an old save fixture.
- Removing content IDs must never break an old save. On load, a person whose activity is gone picks a new one on the next tick, and stock of a removed item is dropped, together with its prices. Whoever was working on a removed recipe picks something new, and nothing is used up. Removed needs, traits and routines are taken off people, along with reasons that name them or a removed item or recipe. If a job is gone, its role ends as in a dismissal, with the memory `role_ended`, and those its holder appointed move up to the next patron. A waiting order to give that job is refused on its tick. If a dungeon is gone, its bounties are refunded and its parties come home; if the activity of a party is gone, the bounty is open again. If a module is gone, it disappears from its building. If a building is gone, it disappears from its plots, with its level and modules, and projects for it are refunded in full. Plots of a removed zone have none, or that of their building. A removed tier is replaced by the smallest one until the next day. Removed gifts, perks, stats and skills are taken off people; the archive and the chronicle keep their IDs. `simulation.repairs` lists all of these.
- Backups are numbered by a counter, not a clock. A new one is written before the oldest is removed, and reading falls back to the newest loadable one and reports those it skipped.
- In the browser they live in the IndexedDB database `exiled-baron` (version 1): save text by key in `backups`, and in `meta` the tab that owns them. Every change checks the owner in the same transaction, so a tab that lost the game cannot write.

## Worker Protocol
Defined in `packages/app/src/protocol.ts`. Not saved and not versioned, because page and worker always ship together.
- Page to worker: `start`, `pause`, `play`, `command`, `inspect`, `requestWorldHash`, `pageHidden`, `exportSave`, `importSave`, `takeOver`, `startNewWorld`.
- Worker to page: `snapshot`, `history`, `event` (`ready`, `commandApplied`, `commandRejected`, `activityChanged`, `expedition`, `economy`, `district`), `worldHash`, `blocked`, `saving`, `saveExported`, `importRejected`.
- `start` continues from the newest backup; its seed and population are only for a new world. `ready` says where the world came from (`new`, `backup`, `import`) and can come again, because an import or another tab can replace the world.
- `blocked` means no world runs in this tab, because the game is open elsewhere or no backup loads.
- The page changes the world only through `command`. Commands given while paused wait, and the first tick after Play applies them in order.
- Commands (`packages/sim/src/commands.ts`): `setWorkPriority` (`value`), `appoint` (`personId`, `jobId` and a mandate), `updateMandate` (`personId` and a mandate), `dismiss` (`personId`), `postBounty` (`dungeonId`, `reward`, `minPartySize` from 1 to 4), `cancelBounty` (`bountyId`), `setZone` (`plotId`, `zoneId`), `queueBuild` (`plotId`, `buildingId`) and `cancelBuild` (`plotId`). A mandate is `mandateScope`, `budgetCap` and `riskTolerance`.
- `commandRejected` carries a permanent code: `invalid_command`, `unknown_person`, `unknown_job`, `already_in_office`, `no_office`, `person_dead`, `unknown_dungeon`, `insufficient_treasury`, `unknown_bounty`, `bounty_active`, `unknown_plot`, `unknown_zone`, `unknown_building`, `plot_occupied`, `zone_mismatch`, `insufficient_stock` or `no_project`. `person_dead` also stands for the archived, and `unknown_person` for someone who never lived there. It comes at once if the command could never apply, otherwise on its tick. Whether the treasury holds a reward, and whether a plot, the treasury and the stock allow a building, is always decided on the tick, because orders before it may move coins. A rejected command changes nothing.
- Snapshots are copies holding only what the desk shows: `tick`, `paused`, `workPriority`, `pendingCommandCount`, `treasury`, `stock`, `dungeonPressure`, `bounties` with their parties, each person's `id`, `name`, `alive`, `injured`, `activityId`, `recipeId` and `jobId`, `market` (`prices`, `history`, `nextCaravanTick`, `lastVisit`), `village` (`tierId`, `population`, `beds`, `buildings`, `averageHazard`, `plots` with their heat, `projects`), and `inspected`: the details of the one person chosen with `inspect`, or null. Details are IDs, codes and points; the page finds the words. `inspect` never changes the world, and a new world ends it.
- `history` carries the whole `chronicle` and `archive`. It comes for every world that starts and whenever the chronicle grew, right before a snapshot. Archived people come without their gift, because it may never have come to light.
- `inspected` includes `joinedTick`, `level` (`value`, `xp`, `xpCost`), `stats` and `skills` (values only), `derivedStats`, `giftId` (null while it is hidden) and `perkIds`. The ceiling `potential` never leaves the worker, except in an exported save.
- `expedition` carries a report: `departed`, or `returned` with the `outcome`, `victimId`, `reward` and `loot`. Reports are news for the host and not part of the world.
- `economy` carries a report: `crafted` or `craftSkipped` (materials were gone) with `personId` and `recipeId`, or `caravan` with the `visit`.
- `district` carries a report: `built` (`plotId`, `buildingId`), `tierChanged` (`from`, `to`), or `event` with the `eventId` and what it changed: `coins`, `goodsLost`, `pressure` and `newcomer` (`id` and `name`).
- The details in `inspected` include `crafting`: every recipe with `blockedBy`, which is null or a permanent code: `wrong_job`, `tier_too_low` or `no_materials`. It is worked out on request and never saved.
- `ready`, the `commandApplied` events since then and a tick are enough to replay a new world headlessly to the same world hash. A world from a backup or import also needs that save.
- An error in the worker stops it for good; the page says so and never continues a half-finished tick.

## State Invariants
Checked after every tick by `npm run sim:check` (`packages/tools/src/invariants.ts`):
- No negative or fractional stock or treasury.
- No orphaned IDs: activities and items exist in content; person IDs are unique and ascending.
- No money from nowhere: all coins held equal `moneyIssued`. Code that creates or destroys coins must change `moneyIssued` by the same amount, and every new holder of coins must join the sum in the check. Holders are the treasury, every `purse` (also of the dead), the bounty escrow, which is the `reward` of every bounty in the world (`coinsInEscrow`), the `caravanReserve`, and the `coins` of every project (`coinsInProjects`). None is negative. Coins enter or leave the world in four places only: `mint_coins` and `mint_toll` create them, a project that is finished or cancelled takes what was spent on it out of the world, and an arriving caravan sets its reserve back to the `reserve` in content and changes `moneyIssued` by the difference, up or down. Wages, skimming, taxes, bounties, estates of the dead, refunds and everything the caravan trades only move coins. A reward that does not divide evenly gives the coins left over one each to the members with the lowest IDs.
- No goods from nowhere: a recipe takes its inputs and adds its outputs in the same step or does nothing, the caravan changes stock only by what its visit lists, a project holds the `goods` taken for it until it is finished or cancelled, and `lose_stock` never takes more than there is. Stock is never negative. Content validation refuses a dismantling recipe that gives back more than making the item took.
- Every price, also past ones, is a whole number from half the base price (rounded up) to twice the base price, so never 0. At most 24 samples are kept per item (`PRICE_SAMPLES_KEPT`).
- The next caravan is never overdue. Someone has a recipe exactly while their activity is of its kind (`craft` or `dismantle`).
- Plots are in ascending ID order, each in a place of its own. Roads and rivers link neighbours, in both directions. A building stands in its own zone.
- A building has a level from 1 to 5 (`MAX_BUILDING_LEVEL`) and at most as many modules as its level has slots, in ascending ID order, each once and only where it fits. A plot without a building has level 1 and no modules.
- A project is on a zoned, empty plot, one per plot, and has less work done than it needs. Nobody builds without a project, and never more than 3 people do (`MAX_BUILDERS`).
- Land value, noise and hazard are whole numbers from 0 to 100 (`HEAT_MAX`).
- Needs are 0 to 10,000 and feelings -100 to 100, both whole numbers. People keep at most 3 reasons and 12 memories.
- Relationships are in ascending ID order; memories are in order of time and never in the future. Nobody refers to themselves. Relationships name people who are present; memories, reasons and the chronicle may also name the archived.
- Someone has a companion exactly while their activity needs company.
- Chain of office: every patron holds a role, and depth is 0 under the player and otherwise one more than the patron's. This also rules out loops. One role per person, in ascending order of the holder's ID. Nobody is deeper than 2.
- Loyalty is 0 to 100, risk tolerance 0, 1 or 2, and budgets are whole numbers from 0. `budgetSpent` may exceed `budgetCap` after the cap was lowered during the day.
- Bounties are in ascending ID order, below `nextBountyId`. Nobody belongs to two parties, volunteers and parties are alive and in ascending ID order, and a party is exactly as large as its bounty asks. Everyone's activity fits their party.
- The dead hold no role, do nothing and are in no party. At least 5 people stay alive, or everyone if fewer than 5 ever lived there (`nextPersonId - 1`).
- Everyone who ever lived is either present or archived, once, and together they have exactly the IDs from 1 to `nextPersonId - 1`. Someone is dead exactly if they have a `diedTick`. Nobody came or died in the future.
- Level, stats and skills are whole numbers from 1 to 999 (`VALUE_MAX`), with less experience than the next point costs. Nobody has the same perk twice. `bestSkill` is at least the best skill of everyone present.
- The chronicle holds at most 200 milestones (`MILESTONES_KEPT`) in order of time, none in the future.
- Pressure is a whole number from 0 to the dungeon's `maxPressure`. Injuries never have negative ticks.
- The same seed and commands give the same hash, both replayed from the start and continued from a save, in Node and in Chromium (`npm run check:browser`).

## Entity & ID Rules
- Permanent string IDs for content entries (`item`, `skill`, `trait`, `job`, `building`, `zone`, `module`, `craft`, `activity`, `need`, `routine`, `dungeon`, `recipe`, `tier`, `event`, `stat`, `rank`, `gift`, `perk`). `cast` IDs are used only within content.
- Numeric runtime IDs for entities in simulation tables.
- Runtime IDs of the starting cast follow its order in content, so that order must not change. New members go at the end.
- Appointment: `personId` (holder), `jobId`, `appointedById` (the patron; null is the player), `appointmentDepth`, `mandateScope` (`village`, `crew`, `self`), `budgetCap` (coins per day), `budgetSpent` (since the day began), `riskTolerance` (0 cautious, 1 balanced, 2 bold), `loyalty` (to the patron), `appointedAtTick`.
- Dungeon (content): `dangerRating` (1 to 999), `maxPressure`, `pressureRiseTicks`, `pressureRelief`, `travelTicks`, `minDelveTicks`, `maxDelveTicks` and `lootTable` (`itemId`, `minQty`, `maxQty`, `weight`).
- Item (content): `basePrice` (coins at the target stock), `tier` (1 to 999), `targetStock`.
- Recipe (content): `kind` (`craft` or `dismantle`), `inputs` and `outputs` (`itemId`, `quantity`), `workTicks`, `jobIds` (who may do it) and `minTier` (1 to 999), which the `craftTier` of these jobs (0 to 999) must reach. Each kind needs exactly one activity with the effect `run_recipe`.
- Caravan (content): `intervalTicks`, `goodsPerVisit`, `buys`, `sells`, `buyPercent` (below 100), `sellPercent` (above 100), `maxQuantity`, `reserve` and `maxTreasuryPercent`.
- Zone (content): `heat` (`landValue`, `noise`, `hazard`). Building (content): `zoneId`, `coinCost`, `stockCost`, `workTicks` (for one builder) and `levelTable`: `beds`, `moduleSlots`, `upkeep` (coins per day) and `heat`, each with exactly 5 values, for levels 1 to 5. Buildings need exactly one activity with the effect `build_project`.
- Module (content): `attachesTo` (buildings or zones), `installedBy` (jobs), `otherInstallers` (words), `status`, `effect`, `tradeOff`, `notes`. It is `deferred` exactly if everything it fits into is.
- Planned entries (content, `planned.jobs`, `zones`, `buildings` and `crafts`): `branch`, `minRank` (1 to 999), `status` (`planned` or `deferred`), `effect`, `tradeOff`, `notes`. Their IDs are permanent and shared with the playable lists, so none is used twice. The simulation never reads them, and no words of content are part of a world or its hash.
- Tier (content, in order from the smallest): `minPopulation`, `minBuildings`, `maxHazard` (average over all plots), `populationLimit`. The first fits any settlement.
- Event (content): `chance` (percent per `eventIntervalTicks`, together at most 100), `chancePerHazard`, `minTierId`, `effect`. One draw from the stream `events` decides in ID order, so at most one happens.
- Village (content): `columns`, `rows`, `roads`, `rivers`, `start` and the heat of every plot, road and river. Newcomers (content): `names` (never one of the present, and one of the archived only once all others are taken), `traitIds`, `maxTraits`, `routineIds`.
- Plot (world): `id` (row by row from the top left, from 1), `x`, `y`, `zoneId`, `buildingId` (both may be null), `level` and `moduleIds` (of the building), `roadTo` and `riverTo` (IDs of linked plots). Project (world, in the order of building): `plotId`, `buildingId`, `coins`, `goods`, `workDone`, `workTicks`.
- Newcomers get `nextPersonId`, which only counts up, so the ID of an archived person is never used again. At most 60 people at a time, the dead included until they are archived (`MAX_PEOPLE`).
- Stat (content): `label`, `short`. Skill (content): `label`. Derived stat (content): `unit`, `base`, `sources` (weights of stats and skills) and `percent` of their weighted average; worked out on request and never saved.
- Rank (content, from the lowest): `minValue`, `alwaysNews`. Called rank because `tier` stands for the settlement.
- Gift (content): `reveal` (a deed and how often, or null) and `effects`. Perk (content): `kind` (`perk` or `scar`), `unlock` (a deed and how often) and `effects`. Traits have `effects` too.
- `training` (content) of activities, jobs, recipes, dungeons and the caravan: experience per stat or skill. `progression` (content) holds the power table, the cost of a point, and what people are born with.
- Deeds count what someone did: `deed.ally_losses`, `deed.builds`, `deed.crafts`, `deed.expeditions`, `deed.recoveries`, `deed.shifts`, `deed.tides`, `deed.trades`, and the ID of a dungeon for wins there.
- Archived person: `id`, `name`, `joinedTick`, `diedTick`, `cause` (`expedition`), `lastJobId`, `bestSkillId`, `bestSkillValue`, `perkIds`, `giftId`, `estate` (coins that went to the treasury).
- Market (world): `marketPrice` per item, `priceHistory` (samples per item, oldest first), `caravanReserve`, `nextCaravanTick`, and `lastCaravanVisit` (`tick`, `bought`, `coinsPaid`, `sold`, `coinsEarned`, seen from the caravan; null before the first).
- Bounty: `id` (counts up, never reused), `dungeonId`, `reward` (coins in escrow), `minPartySize`, `postedAtTick`, `volunteerIds` (waiting). It is active while an expedition names it, and leaves the world once paid or cancelled.
- Expedition: `bountyId`, `dungeonId`, `partyIds`, `phase` (`travel`, then `delve`), `ticksRemaining` (in this phase). Outcomes, exactly one each: `success`, `retreat`, `injury`, `death`. After anything but a success the bounty is open again.
- Person: `recipeId` (what they are making or taking apart, or null), `alive` (the dead stay in the list for a day), `injuredTicks` (until recovered), `lastRefusal` (`tick`, `bountyId`, `points`, `chosenPoints`, `reasons`; null once that bounty is gone or they take one).
- Mandates only add points to choices and limit what hiring, wages and skimming may cost. They never decide for the holder.

## Reasons & Memories
Codes are permanent like content IDs, because saves and hashes contain them (`packages/sim/src/minds.ts`).
- Reason: `{ code, contentId, personId, points }`, always all four fields. Codes: `allegiance`, `base`, `company`, `crowded`, `danger`, `demand`, `duty`, `injured`, `loyalty`, `mandate`, `margin`, `need`, `recent_ally_death`, `recent_ally_injury`, `recent_caught`, `recent_injury`, `recent_no_party`, `recent_quarrel`, `recent_retreat`, `recent_talk`, `recent_win`, `reward`, `routine`, `supply`, `trait`, `work_priority`. `loyalty` is about skimming, `allegiance` about bounties, `crowded` about others who are building already. `margin` (names the recipe), `demand` and `supply` (name the item made or used up) are about recipes.
- Reasons are ordered by size of `points`, then `code`, `contentId` and `personId`. Parts worth 0 points are left out.
- Memory: `{ tick, code, personId }`, where null stands for the player, or for nobody if the code is not about anyone else. Codes:
  - `appointed`, `good_talk`, `quarrel` (a talk that went badly, or for a patron, catching this person skimming).
  - `dismissed` (lost their job by order of the player) and `role_ended` (content no longer has the job; names the former patron).
  - `patron_lost` (the patron named lost their job).
  - `arrived` (came to live here; about nobody else).
  - `expedition_won`, `expedition_retreated`, `injured`, `party_not_formed` and `died` (about nobody else).
  - `materials_gone` (a recipe could not be finished; about nobody else).
  - `friend_injured` and `ally_died` (name the person; for the rest of the party, and for friends at home).
  - `patron_died` (the patron named died).
  - `skimmed`, `caught_skimming` and `unpaid` (all name the patron).

## Chronicle
Milestone: `{ tick, code, personId, contentId, value }`, always all five fields. The codes are permanent (`packages/sim/src/chronicle.ts`): `building_completed` (`value` is the plot), `caravan_big_trade` (coins), `expedition_death`, `expedition_escape`, `expedition_major_win` (chance in percent, names the member with the lowest ID), `gift_revealed`, `perk_earned`, `person_archived` (coins), `rare_omen` (pressure added), `tier_changed` (1 up, -1 down) and `tier_reached` (names the skill, `value` is how good they are now).

## LOD Contract
- Watched region runs in full detail; distant regions summarize and conserve people, goods, and money across transitions.