# Phase 08 — Remaining feature integration

Status: Not started. Dependencies: 05–07.

## Scope
1. Implement review create/edit and server confirmation, account history, correct CTA and exactly-once rewards. Implement simple voucher redemption and reconcile pricing if retained.
2. Compute rider earnings/history from delivered records consistently, restore weekly trend data and align partner totals to documented demo calculations.
3. Implement real account preferences, favourites if still pending, support tickets, simplified onboarding approval and proof metadata using fictional fixtures or emulator storage. No real identity or paid storage requirement.
4. Centralize AI chat/request logic and per-user session history; use Gemini server-side, labelled deterministic fallback, support all recommendation add actions. Preserve prior functionality.

## Related audit IDs
FM-008, FM-009, FM-010, FM-014, FM-015, FM-017, TECH-05, TECH-09. Check the full register for overlap.

## Acceptance gate
Secondary actions persist or are explicitly labelled fixtures; review/reward/earnings totals reconcile; no silent failure or unsupported feature labels.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-08.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
