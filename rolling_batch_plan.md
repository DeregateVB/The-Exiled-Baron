# Batch Plan

## Active Batch: Step 0 — Batch 1 (Skeleton & Determinism)
- Scope: Scaffold `packages/sim`, `packages/content`, `packages/app`, `packages/tools` (TS strict, Vite, Vitest, lint rule for one-way imports).
- Implement fixed-timestep tick core (10 tps), pause state, seeded RNG streams per system, and minimal person-activity stub.
- Add headless determinism test (same seed + same commands = identical state hash).
- Non-goals: No IndexedDB/export UI yet, no Web Worker wiring yet, no combat/economy depth.
- Verification: typecheck, lint, `vitest run`, determinism test.

## Next Batches (Do Not Start Until Approved)
- Batch 2 (Step 0): Versioned save/load, export/import, rotating backup interface, headless invariant runner (no negative stock, no money-from-nowhere).
- Batch 3 (Step 0): Web Worker sim host, command/snapshot protocol, minimal Alpha Desk-style list showing changing activities.
- V1 Emphasis (after Step 0): Step 1 (minds/inspector, appointment lineage) -> thin Step 2 (supply/bounty bridge) -> Step 3 (craft chains/local prices) -> Step 4 (zoning, staff mandates, growth/perks).