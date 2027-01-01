# Batch Plan

## Active Batch: Step 0 — Batch 4 (Browser Backups)
- Scope: IndexedDB adapter for the `SaveStorage` interface, rotating 5 backups through `BackupRotation`, fallback to the newest valid save, export/import, one running tab at a time, and a persistent storage request from the page, all behind a platform layer in `packages/app`. `packages/sim` stays free of browser APIs, and the save format stays at version 1.
- Non-goals: No combat/economy depth, no inspector tabs, no list of older backups to choose from.
- Verification: `npm run verify` (typecheck, lint, test, build, `sim:check`) and `npm run check:browser` (Chromium). Firefox, Safari and a really minimized window are checked by hand.

## Done
- Batch 1 (Step 0): Skeleton and determinism (PR 1).
- Batch 2 (Step 0): Saves, export/import, invariants (PR 2).
- Batch 3 (Step 0): Web worker host, live people view (PR 3).

## Next Batches (Do Not Start Until Approved)
- V1 Emphasis (after Step 0): Step 1 (minds/inspector, appointment lineage) -> thin Step 2 (supply/bounty bridge) -> Step 3 (craft chains/local prices) -> Step 4 (zoning, staff mandates, growth/perks).