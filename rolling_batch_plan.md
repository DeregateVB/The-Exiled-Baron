# Batch Plan

## Active Batch: Step 0 — Batch 3 (Web Worker Host, Live People View)
- Scope: The simulation runs in a Web Worker behind a typed command/snapshot/event protocol. Minimal Alpha Desk: Pause/Play, status, ticker, live people list, work priority. Ticks driven by elapsed time with capped catch-up; notes and tests on background tabs.
- Non-goals: No full inspector tabs, no combat/economy depth, no browser storage.
- Verification: `npm run verify` (typecheck, lint, test, build, `sim:check`) and `npm run check:browser` (Chromium against Node).

## Done
- Batch 1 (Step 0): Skeleton and determinism (PR 1).
- Batch 2 (Step 0): Saves, export/import, invariants (PR 2).

## Next Batches (Do Not Start Until Approved)
- Batch 4 (Step 0): Browser Backups.
  - Scope: IndexedDB adapter for the `SaveStorage` interface, rotating 5 backups through `BackupRotation`, and a persistent storage request, all behind a platform layer in `packages/app`. `packages/sim` stays free of browser APIs.
  - Note: workers can use IndexedDB, but `navigator.storage.persist()` only exists on the page, so the request has to be made there.
- V1 Emphasis (after Step 0): Step 1 (minds/inspector, appointment lineage) -> thin Step 2 (supply/bounty bridge) -> Step 3 (craft chains/local prices) -> Step 4 (zoning, staff mandates, growth/perks).