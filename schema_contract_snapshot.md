# Schema & Contract Snapshot

High-level data contracts and invariants. Keep updated whenever a PR changes save formats, content schemas, or LOD boundaries.

## Save Format
- Current `SAVE_VERSION`: `3` (`packages/sim/src/migrations.ts`).
- A save is canonical JSON text (sorted keys, no spaces, integers only), so the same state always gives identical text:
  `{ "checksum", "data": { "pendingCommands", "world" }, "format": "exiled-baron-save", "version" }`
- `checksum` is the state hash of `{ version, data }` in canonical form, so reformatting a file does not break it. It detects damage; it is not protection against deliberate edits.
- Load order: format, version, checksum of the data as written, migrations, structure check, removed content. `SaveError.reason` is `not-a-save`, `newer-version`, `checksum-mismatch` or `invalid-data`.
- The structure check lists every field. It also refuses references to people who do not exist and a broken chain of office. New state fails it until it is added there, which is the cue to raise the version.
- Saved: the world and commands still waiting. Not saved: leftover milliseconds, the pause state (a loaded game starts paused) and the command log (a replay after loading starts from that save).

| Version | World state |
| :--- | :--- |
| 0 | Batch 1: `seed`, `tick`, `workPriority`, `people`, `rng`. Never released; kept as the first migration fixture. |
| 1 | Adds `treasury`, `moneyIssued` and `stock`. Migrated saves start at 0 coins and no stock. |
| 2 | Batch 5. People gain `name`, `companionId`, `needs`, `traits`, `routineId`, `reasons`, `memories`, `relationships`. Adds `appointments` and the random streams `mind` and `talk`. In migrated saves people 1 to 10 become the starting cast with its roles, appointed at the tick of the save; needs start at 0. Everything saved before is kept. |
| 3 | Batch 6. People gain `purse`, appointments gain `budgetCap`, `budgetSpent`, `riskTolerance` and `loyalty`. Adds the random stream `audit` and three kinds of waiting commands. Migrated roles get a budget of 12, 6 or 0 coins for the scope `village`, `crew` or `self`, risk 1 and loyalty 50; purses start empty. Everything saved before is kept. |

- Migration rule: Every version bump ships a migration + test using an old save fixture.
- Removing content IDs must never break an old save. On load, a person whose activity is gone picks a new one on the next tick, and stock of a removed item is dropped. Removed needs, traits and routines are taken off people, along with reasons that name them. If a job is gone, its role ends as in a dismissal, with the memory `role_ended`, and those its holder appointed move up to the next patron. A waiting order to give that job is refused on its tick. `simulation.repairs` lists both.
- Backups are numbered by a counter, not a clock. A new one is written before the oldest is removed, and reading falls back to the newest loadable one and reports those it skipped.
- In the browser they live in the IndexedDB database `exiled-baron` (version 1): save text by key in `backups`, and in `meta` the tab that owns them. Every change checks the owner in the same transaction, so a tab that lost the game cannot write.

## Worker Protocol
Defined in `packages/app/src/protocol.ts`. Not saved and not versioned, because page and worker always ship together.
- Page to worker: `start`, `pause`, `play`, `command`, `inspect`, `requestWorldHash`, `pageHidden`, `exportSave`, `importSave`, `takeOver`, `startNewWorld`.
- Worker to page: `snapshot`, `event` (`ready`, `commandApplied`, `commandRejected`, `activityChanged`), `worldHash`, `blocked`, `saving`, `saveExported`, `importRejected`.
- `start` continues from the newest backup; its seed and population are only for a new world. `ready` says where the world came from (`new`, `backup`, `import`) and can come again, because an import or another tab can replace the world.
- `blocked` means no world runs in this tab, because the game is open elsewhere or no backup loads.
- The page changes the world only through `command`. Commands given while paused wait, and the first tick after Play applies them in order.
- Commands (`packages/sim/src/commands.ts`): `setWorkPriority` (`value`), `appoint` (`personId`, `jobId` and a mandate), `updateMandate` (`personId` and a mandate) and `dismiss` (`personId`). A mandate is `mandateScope`, `budgetCap` and `riskTolerance`.
- `commandRejected` carries a permanent code: `invalid_command`, `unknown_person`, `unknown_job`, `already_in_office` or `no_office`. It comes at once if the command could never apply, otherwise on its tick. A rejected command changes nothing.
- Snapshots are copies holding only what the desk shows: `tick`, `paused`, `workPriority`, `pendingCommandCount`, each person's `id`, `name`, `activityId` and `jobId`, and `inspected`: the details of the one person chosen with `inspect`, or null. Details are IDs, codes and points; the page finds the words. `inspect` never changes the world, and a new world ends it.
- `ready`, the `commandApplied` events since then and a tick are enough to replay a new world headlessly to the same world hash. A world from a backup or import also needs that save.
- An error in the worker stops it for good; the page says so and never continues a half-finished tick.

## State Invariants
Checked after every tick by `npm run sim:check` (`packages/tools/src/invariants.ts`):
- No negative or fractional stock or treasury.
- No orphaned IDs: activities and items exist in content; person IDs are unique and ascending.
- No money from nowhere: all coins held equal `moneyIssued`. Code that creates or destroys coins must change `moneyIssued` by the same amount, and every new holder of coins must join the sum in the check. Holders are the treasury and every `purse`, none of them negative. Only `mint_coins` creates coins; wages and skimming move them.
- Needs are 0 to 10,000 and feelings -100 to 100, both whole numbers. People keep at most 3 reasons and 12 memories.
- Relationships are in ascending ID order; memories are in order of time and never in the future. Nobody refers to themselves or to someone who does not exist.
- Someone has a companion exactly while their activity needs company.
- Chain of office: every patron holds a role, and depth is 0 under the player and otherwise one more than the patron's. This also rules out loops. One role per person, in ascending order of the holder's ID. Nobody is deeper than 2.
- Loyalty is 0 to 100, risk tolerance 0, 1 or 2, and budgets are whole numbers from 0. `budgetSpent` may exceed `budgetCap` after the cap was lowered during the day.
- The same seed and commands give the same hash, both replayed from the start and continued from a save, in Node and in Chromium (`npm run check:browser`).

## Entity & ID Rules
- Permanent string IDs for content entries (`item`, `skill`, `trait`, `job`, `building`, `zone`, `activity`, `need`, `routine`). `cast` IDs are used only within content.
- Numeric runtime IDs for entities in simulation tables.
- Runtime IDs of the starting cast follow its order in content, so that order must not change. New members go at the end.
- Appointment: `personId` (holder), `jobId`, `appointedById` (the patron; null is the player), `appointmentDepth`, `mandateScope` (`village`, `crew`, `self`), `budgetCap` (coins per day), `budgetSpent` (since the day began), `riskTolerance` (0 cautious, 1 balanced, 2 bold), `loyalty` (to the patron), `appointedAtTick`.
- Mandates only add points to choices and limit what hiring, wages and skimming may cost. They never decide for the holder.

## Reasons & Memories
Codes are permanent like content IDs, because saves and hashes contain them (`packages/sim/src/minds.ts`).
- Reason: `{ code, contentId, personId, points }`, always all four fields. Codes: `base`, `company`, `duty`, `loyalty`, `mandate`, `need`, `recent_caught`, `recent_quarrel`, `recent_talk`, `routine`, `trait`, `work_priority`.
- Reasons are ordered by size of `points`, then `code`, `contentId` and `personId`. Parts worth 0 points are left out.
- Memory: `{ tick, code, personId }`, where null stands for the player. Codes:
  - `appointed`, `good_talk`, `quarrel` (a talk that went badly, or for a patron, catching this person skimming).
  - `dismissed` (lost their job by order of the player) and `role_ended` (content no longer has the job; names the former patron).
  - `patron_lost` (the patron named lost their job).
  - `skimmed`, `caught_skimming` and `unpaid` (all name the patron).

## LOD Contract
- Watched region runs in full detail; distant regions summarize and conserve people, goods, and money across transitions.