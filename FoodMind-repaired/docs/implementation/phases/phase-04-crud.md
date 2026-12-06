# Phase 04 — Restaurant and customer CRUD

Status: Not started. Dependencies: 03.

## Scope
1. Migrate catalog reads, restaurant detail, stable item/option IDs, menu create/update/delete/availability/reorder and store profile/availability into Firestore-backed routes.
2. Migrate customer profile, addresses, favourites and nonprivileged settings; no localStorage source of truth. Support multiple restaurants and duplicate dish names.
3. Implement simple backend partner/rider onboarding submission and server-controlled approval/provisioning using fictional fixtures. Keep partner preview non-mutating.
4. Handle invalid resources, failed writes, sorted/filtered reorder and unsaved edits. Test cross-session refresh; immediate propagation is phase 06.

## Related audit IDs
FM-004, FM-008, FM-019, FM-020, TECH-03, TECH-06, TECH-09. Check the full register for overlap.

## Acceptance gate
Backend-backed edits persist and are visible on reload across sessions; unauthorized changes denied; multiple restaurants and menu options work.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-04.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
