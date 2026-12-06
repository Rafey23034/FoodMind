# Phase 01 — Shared architecture and decoupling

Status: Not started. Dependencies: 00.

## Scope
1. Map direct @foodmind/mobile imports and Metro overrides; create @foodmind/core with correct workspace entry points and package dependencies.
2. Extract pure contracts, selectors, pricing/format utilities, API services, Redux and reusable hooks in small behavior-preserving slices. Introduce explicit platform adapters for storage, location, confirmation and navigation.
3. Split workspaces.js and apiThunks.js by responsibility without broad UI redesign. Extract neutral reusable views if necessary; retain temporary compatibility adapters for screens until phase 09.
4. Run baseline checks after each move; do not remove SQL or replace Auth in this phase. Document remaining app imports and phase 10 removal.

## Related audit IDs
TECH-07, TECH-08. Check the full register for overlap.

## Acceptance gate
Existing baseline behavior preserved; new shared core is importable from both apps; no new cross-app dependencies; regression/build evidence recorded.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-01.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
