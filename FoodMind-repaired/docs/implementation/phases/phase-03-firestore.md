# Phase 03 — Firestore schema, rules and seed

Status: Not started. Dependencies: 02.

## Scope
1. Refine FIREBASE.md collections from existing contracts; convert SQL IDs and catalog to stable string IDs and immutable order snapshots.
2. Implement Firestore Admin connection, server timestamps, security rules/indexes and isolated emulator config. Verify deny-by-default and owner/participant reads; no direct privileged writes.
3. Create idempotent seed script with fictional customer, partner, rider and at least two restaurants plus menu options. Reuse existing food assets; no destructive resets by default.
4. Test positive and negative rule queries, role boundaries and repeated seed runs. Document exact local setup. Cloud deployment/seeding requires approval.

## Related audit IDs
TECH-03. Check the full register for overlap.

## Acceptance gate
Emulator seeds and rules tests pass; stable IDs and valid fixtures available to both apps; cloud status separately recorded.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-03.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
