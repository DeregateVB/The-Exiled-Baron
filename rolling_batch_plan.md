# Batch Plan

## Active Batch: Step 1 — Batch 5 (Village Minds, Appointment Lineage & Inspector)
- Scope: a starting cast of 10 with needs, traits, routines, memories and relationships; utility scoring with seeded tie-breaks and structured reasons; roles with patron, depth and mandate scope; a read-only inspector on the Alpha Desk; save version 2 with migrations from versions 0 and 1.
- Non-goals: No combat, bosses or multi-town LOD, no craft chains, prices or caravans, no changes to the IndexedDB adapter, no Tauri. Appointing and dismissing are not in the game yet, and mandates have no effect.
- Verification: `npm run verify` (typecheck, lint, test, build, `sim:check`) and `npm run check:browser` (Chromium).
- Manual, still unverified: Firefox, Safari, and a window that is really minimized for 1 minute.

## Done
- Batch 1 (Step 0): Skeleton and determinism (PR 1).
- Batch 2 (Step 0): Saves, export/import, invariants (PR 2).
- Batch 3 (Step 0): Web worker host, live people view (PR 3).
- Batch 4 (Step 0): Browser backups, export/import, one running tab (PR 4). Checked in Chromium only; see the manual checks above.

## Next Batches (Do Not Start Until Approved)
- V1 Emphasis (after Step 1): thin Step 2 (supply/bounty bridge) -> Step 3 (craft chains/local prices) -> Step 4 (zoning, staff mandates, growth/perks).