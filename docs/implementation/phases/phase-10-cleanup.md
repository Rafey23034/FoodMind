# Phase 10 — Feature parity and cleanup

Status: Not started. Dependencies: 09.

## Scope
1. Review every FEATURE_PARITY row; restore missing capabilities (including rider weekly earnings and account settings) and intentional redirects for consolidated screens.
2. Eliminate remaining web imports from mobile, old resolver swaps, SQL runtime dependencies/config/scripts, custom JWT/WS and obsolete fallback storage after replacement checks. Preserve useful tests by migrating them.
3. Remove confirmed unreachable modules only after search, route tests and approval of behavior changes. Review package lock and docs; no unrelated upgrades.
4. Run full available test/check/build matrix, native checks and search for obsolete paths. Document any explicitly retained fixtures.

## Related audit IDs
FM-010, TECH-07, TECH-08. Check the full register for overlap.

## Acceptance gate
58 baseline capabilities accounted for, no active MySQL/custom WS/custom credential dependency, no direct app-to-app imports, no lost behavior.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-10.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
