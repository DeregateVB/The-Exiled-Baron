# Schema & Contract Snapshot

High-level data contracts and invariants. Keep updated whenever a PR changes save formats, content schemas, or LOD boundaries.

## Save Format
- Current `SAVE_VERSION`: `1` (`packages/sim/src/migrations.ts`).
- A save is canonical JSON text (sorted keys, no spaces, integers only), so the same state always gives identical text:
  `{ "checksum", "data": { "pendingCommands", "world" }, "format": "exiled-baron-save", "version" }`
- `checksum` is the state hash of `{ version, data }` in canonical form, so reformatting a file does not break it. It detects damage; it is not protection against deliberate edits.
- Load order: format, version, checksum of the data as written, migrations, structure check, removed content. `SaveError.reason` is `not-a-save`, `newer-version`, `checksum-mismatch` or `invalid-data`.
- The structure check lists every field. New state fails it until it is added there, which is the cue to raise the version.
- Saved: the world and commands still waiting. Not saved: leftover milliseconds, the pause state (a loaded game starts paused) and the command log (a replay after loading starts from that save).

| Version | World state |
| :--- | :--- |
| 0 | Batch 1: `seed`, `tick`, `workPriority`, `people`, `rng`. Never released; kept as the first migration fixture. |
| 1 | Adds `treasury`, `moneyIssued` and `stock`. Migrated saves start at 0 coins and no stock. |

- Migration rule: Every version bump ships a migration + test using an old save fixture.
- Removing content IDs must never break an old save. On load, a person whose activity is gone picks a new one on the next tick, and stock of a removed item is dropped. `simulation.repairs` lists both.
- Backups are numbered by a counter, not a clock. A new one is written before the oldest is removed, and reading falls back to the newest loadable one and reports those it skipped.

## Worker Protocol
Defined in `packages/app/src/protocol.ts`. Not saved and not versioned, because page and worker always ship together.
- Page to worker: `start`, `pause`, `play`, `command`, `requestWorldHash`.
- Worker to page: `snapshot`, `event` (`ready`, `commandApplied`, `commandRejected`, `activityChanged`), `worldHash`.
- The page changes the world only through `command`. Commands given while paused wait, and the first tick after Play applies them in order.
- Snapshots are copies holding only what the desk shows: `tick`, `paused`, `workPriority`, `pendingCommandCount` and each person's `id` and `activityId`.
- `ready`, the `commandApplied` events and a tick are enough to replay a session headlessly to the same world hash.
- An error in the worker stops it for good; the page says so and never continues a half-finished tick.

## State Invariants
Checked after every tick by `npm run sim:check` (`packages/tools/src/invariants.ts`):
- No negative or fractional stock or treasury.
- No orphaned IDs: activities and items exist in content; person IDs are unique and ascending.
- No money from nowhere: all coins held equal `moneyIssued`. Code that creates or destroys coins must change `moneyIssued` by the same amount, and every new holder of coins must join the sum in the check.
- The same seed and commands give the same hash, both replayed from the start and continued from a save, in Node and in Chromium (`npm run check:browser`).

## Entity & ID Rules
- Permanent string IDs for content entries (`item`, `skill`, `trait`, `job`, `building`, `zone`, `activity`).
- Numeric runtime IDs for entities in simulation tables.
- Appointment lineage fields (Step 1+): `appointedById`, `appointmentDepth`, `mandateScope`.

## LOD Contract
- Watched region runs in full detail; distant regions summarize and conserve people, goods, and money across transitions.