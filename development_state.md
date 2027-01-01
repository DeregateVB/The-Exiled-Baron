# Development State
- Milestone: Step 0 / Batch 1 (implemented, in review)
- Verified commands (Node 22.24, after `npm ci`): `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`; `npm run verify` runs all four. Headless run: `npm run sim:headless -- --seed 1 --ticks 10000`.
- Version pin: TypeScript stays at 6.0.x until typescript-eslint supports 7.x.
- Open design decisions:
  - Starting scenario (village size, starter cast, initial roles).
  - Boss respawn rules (cooldowns, escalation/mutation caps, fame decay).
  - V1 trade scope (local village market & guild bounties only vs. player-run shops/caravans).
  - Sub-appointee authority (quiet replacement inside loose budget vs. notify/ask Lord first).
- Known risks: background-tab throttling, save migration drift, scope creep before 10-person fun test.