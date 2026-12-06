# Phase 11 — Final QA and course documentation

Status: Not started. Dependencies: 10.

## Scope
1. Run focused tests, full regression, source checks and production web export; verify Android/Expo where available. Record exact environment and outputs.
2. Execute cross-role demo from VERIFICATION.md twice with different platform assignments, including failure paths and map simulator; verify live provider keys if configured.
3. Document setup from clean checkout, env examples, Firebase emulator/approved cloud setup, architecture/schema, rules, seed usage and demo credentials created locally (fictional only).
4. Reconcile audit register, parity and progress; close only proven issues. List optional production features deliberately excluded and remaining integration blockers.

## Related audit IDs
FM-011, TECH-11, TECH-12. Check the full register for overlap.

## Acceptance gate
Repeatable course demo, accurate documentation, verified essential flows and no hidden blockers. No unsupported claim of production readiness.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-11.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
