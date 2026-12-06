# Phase 00 — Baseline and planning

Status: Not started. Dependencies: None.

## Scope
1. Inspect current git status, README/HANDOFF, package files, scripts, navigation, tests and both audit sources. Record source differences and environment prerequisites.
2. Check OpenCode/Superpowers availability and read-only Firebase MCP project metadata; do not assume Auth/Firestore enabled or Admin runtime credentials available.
3. Run available non-destructive baseline checks and builds, noting failures; browser walk-through if available. Do not reset SQL or seed cloud.
4. Validate all feature parity rows and audit IDs; create a detailed approved phase 01 plan with exact files and test cases.

## Related audit IDs
Baseline / cross-cutting verification. Check the full register for overlap.

## Acceptance gate
Inventory, tool/config status, baseline test evidence and blockers documented; no application changes.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-00.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
