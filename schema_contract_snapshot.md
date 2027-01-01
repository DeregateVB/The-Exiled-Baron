# Schema & Contract Snapshot

High-level data contracts and invariants. Keep updated whenever a PR changes save formats, content schemas, or LOD boundaries.

## Save Format
- Current `SAVE_VERSION`: `0` (not implemented yet; introduced in Step 0 — Batch 2).
- Migration rule: Every version bump ships a migration + test using an old save fixture.
- Removing content IDs must never break an old save.

## Entity & ID Rules
- Permanent string IDs for content entries (`item`, `skill`, `trait`, `job`, `building`, `zone`, `activity`).
- Numeric runtime IDs for entities in simulation tables.
- Appointment lineage fields (Step 1+): `appointedById`, `appointmentDepth`, `mandateScope`.

## LOD Contract
- Watched region runs in full detail; distant regions summarize and conserve people, goods, and money across transitions.