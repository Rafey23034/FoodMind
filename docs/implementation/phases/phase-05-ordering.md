# Phase 05 — Order and delivery lifecycle

Status: Not started. Dependencies: 04.

## Scope
1. Implement authoritative quote and immutable purchased item/option/address snapshots. Preserve fees, COD, quantities, delivery note and existing discount behavior. Validate changed prices and availability.
2. Use Firestore transaction for stable checkout-attempt idempotency; same retry returns same order, changed payload rejected. Preserve cart on failure; no fallback fake order.
3. Migrate partner accept/reject/prep/ready/delay and rider eligibility/offers/accept/pickup/complete/cancel rules. Atomic assignment; only authorized participant can transition. Do not expose pickup secrets to unassigned riders.
4. Use backend totals, receipt and timestamp consistency. Test two riders racing, duplicate checkout, invalid state transitions, failure handling and full order lifecycle across separate sessions (refresh allowed here).

## Related audit IDs
FM-002, FM-004, TECH-01, TECH-03, TECH-04, TECH-06. Check the full register for overlap.

## Acceptance gate
Complete Firebase-backed COD lifecycle verified with correct total, note, ownership, pickup and single assignment; no duplicate orders or fake success.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-05.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
