# Phase 07 — Mapbox and location tracking

Status: Not started. Dependencies: 06.

## Scope
1. Inspect existing maps service and token variables. Ask for missing token only if required; use eligible account and scoped public token. No permanent storage of unlicensed temporary geocoding results.
2. Keep route fetching separate from marker updates; implement valid route display on web/native using compatible existing components or platform adapters; provide truthful fallback if key absent.
3. Implement foreground location permission and explicit fictional simulator; authorized assigned rider only, active delivery scope, throttled coordinate updates, stale indicator and stop on completion/logout.
4. Correct unassigned rider marker, ETA/address/status labels and participant visibility. Test real Mapbox response if configured, otherwise mark integration blocked and verify simulation separately.

## Related audit IDs
FM-017, FM-018, TECH-05. Check the full register for overlap.

## Acceptance gate
Authorized simulation updates propagate to customer/partner; permissions and cleanup verified. Real route rendering verified when token available; otherwise gate remains explicitly blocked or user approves scoped demo-only alternative.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-07.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
