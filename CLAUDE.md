# The Exiled Baron — Lead Engineer Guide

## Working Rules
- One batch per fresh thread. Implement only the active batch in `rolling_batch_plan.md`; stop when done.
- Propose a short plan before writing code on a new milestone; wait for approval.
- Prefer repo paths over re-pasting files. Report concise evidence (files, commands, results).
- Never claim speed or correctness without running tests/benchmarks.

## Vision & Hard Invariants
- Real-time sim with pause only; NO offline progress when closed.
- Guiding hand (Majesty-like): zoning, mandates, budgets, bounties, appointments (including sub-appointees & chains of office); NO scripted questlines.
- Zero-to-hero emergence; respawning/escalating bosses (including the mountain dragon).
- NO LLM in the simulation loop.
- Monorepo boundaries: `packages/app` -> `packages/sim`, `packages/content` (never `sim` -> `app`).
- Determinism: fixed timestep (10 tps), seeded RNG streams per system, integer money/quantities, stable order.
- Content-as-data with permanent IDs and build-time validation; versioned saves + migrations.
- Text-first Alpha Desk UI; keep spatial/ID data separate so pixel art/Tauri stay possible later.