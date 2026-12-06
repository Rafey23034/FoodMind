# Phase 06 — Real-time synchronization

Status: Not started. Dependencies: 05.

## Scope
1. Create shared role-scoped Firestore subscription manager/hooks, using onSnapshot with appropriate queries/indexes. Sync catalog, restaurant availability, orders, offers and relevant histories.
2. Deduplicate listeners, unsubscribe on logout/account switch/unmount, handle permission errors/reconnect and avoid stale cache overwrites. Distinguish loading from empty.
3. Remove replaced ten-second polling and custom WebSocket use after verified. Keep compatibility code only where documented and inactive in Firebase mode.
4. Test independent customer/partner/rider sessions and deep-link/reload resource hydration, including account switch and connection interruption.

## Related audit IDs
FM-007, FM-022, TECH-03, TECH-10. Check the full register for overlap.

## Acceptance gate
All roles receive relevant changes without manual refresh or duplicate intervals; listener cleanup and isolation verified.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-06.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
