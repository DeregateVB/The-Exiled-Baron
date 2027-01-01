# Batch Plan

## Active Batch: Step 0 — Batch 2 (Saves, Export/Import, Invariants)
- Scope: Versioned save/load with migrations, export/import as JSON text, rotating backups behind a storage interface, headless invariant runner (no negative stock, no orphaned IDs, no money-from-nowhere, replay/hash consistency).
- Minimal treasury, stock and one placeholder item, so the invariants check real state.
- Non-goals: No Web Worker wiring or live activity list, no browser storage implementation, no combat/economy depth.
- Verification: typecheck, lint, `vitest run`, build, `npm run sim:check`.

## Done
- Batch 1 (Step 0): Skeleton and determinism (PR 1).

## Next Batches (Do Not Start Until Approved)
- Batch 3 (Step 0): Web Worker sim host, command/snapshot protocol, minimal Alpha Desk-style list showing changing activities.
- V1 Emphasis (after Step 0): Step 1 (minds/inspector, appointment lineage) -> thin Step 2 (supply/bounty bridge) -> Step 3 (craft chains/local prices) -> Step 4 (zoning, staff mandates, growth/perks).