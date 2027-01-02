# Batch Plan

## Active Batch
None. Batch 14 (List 2, Batch A) is complete with its PR, and the next batch waits for its spec and approval.
- Manual, still unverified: Firefox, Safari, and a window that is really minimized for 1 minute.

## Done
- Batch 1 (Step 0): Skeleton and determinism (PR 1).
- Batch 2 (Step 0): Saves, export/import, invariants (PR 2).
- Batch 3 (Step 0): Web worker host, live people view (PR 3).
- Batch 4 (Step 0): Browser backups, export/import, one running tab (PR 4). Checked in Chromium only; see the manual checks above.
- Batch 5 (Step 1): Village minds, appointment lineage, inspector, save version 2 (PR 5).
- Batch 6 (Step 1): Active appointments and patron drift, save version 3. Orders to appoint, dismiss and change mandates; income from work, wages, hiring, skimming and loyalty; controls in the inspector (PR 6). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 7 (Step 2, thin): Guild, bounties and expeditions, save version 4. One dungeon with rising pressure, bounties paid from escrow, parties that decide for themselves, injury, death and raw loot; a Guild section on the desk (PR 7). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 8 (Step 3, thin): Craft chains and local market, save version 5. Recipes that people choose by themselves, an artisan job, prices that follow the stock with a short history, and one caravan per day; a Market section on the desk (PR 8). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 9 (Step 4, first half): Zoning, district growth and events, save version 6. A map of 20 plots with zones, buildings that villagers put up by themselves, land value, noise and hazard, settlement tiers, newcomers and other events; a Districts section on the desk (PR 9). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 10 (Step 4, second half): Progression, chronicle and archiving, save version 7. Stats and skills from 1 to 999 that grow with what people do, teaching, hidden gifts and ceilings, perks and scars, an archive of the dead and a chronicle of milestones; more in the inspector and a Chronicle section on the desk (PR 10). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 11 (content base, List 1): World, zones, buildings and roles, save version 8. A validated catalogue of 209 planned or deferred entries, tables for building levels 1 to 5, and a level and modules on every plot; nothing new is playable yet (PR 11). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 12 (content base, List 1): First playable entries, save version 9. Tavern, dismantle yard and barracks, five modules, orders for upgrades and modules under someone in charge who may refuse, daily upkeep and wear; all effects are data (PR 12). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 13 (content base, List 1): Module swaps and balance, save version 10. Modules can be swapped and taken out with salvage, cottage, farmstead, longhouse and watchtower can be raised, and `npm run sim:balance` checks the numbers of the tavern, dismantle yard and barracks; two skill requirements changed (PR 13). Checked with `npm run verify` and `npm run check:browser` (Chromium only).
- Batch 14 (List 2, Batch A): Content, validation and status hooks, still save version 10. 433 planned dungeons, monsters, bosses, rare spawns and events and 20 status hooks as data that only checks read; nothing new is playable. Checked with `npm run verify` and `npm run check:browser` (Chromium only).

## Next Batches (Do Not Start Until Approved)
- List 2, Batch B: one shared resolver for statuses and effects, tested, with no List 2 entry using it in play yet.
- List 2, Batch C: a few entries of List 2 become playable with what Batch B added. Which ones is decided once Batch B is merged.
- Everything else is not decided yet. Batches 12 and 13 left open: making more planned entries playable, staff who decide about upgrades and modules themselves, and the trade-offs of the barracks and the dismantle yard that `development_state.md` lists. Hovercraft stay `deferred`. The spec of Batch 10 names items and artifacts with their own histories as a later batch.
