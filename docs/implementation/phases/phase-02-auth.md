# Phase 02 — Firebase Authentication

Status: Not started. Dependencies: 01.

## Scope
1. Inspect Firebase preflight; use compatible npm SDK, singleton initialization, browser/native persistence and local Admin credentials or emulator. Keep secrets out of git.
2. Implement register/login/logout and identity restoration for all roles. Use server-controlled role/approval records; verify ID tokens in Express middleware; enforce resource ownership. Coordinate minimal user-profile contract with phase 03.
3. Distinguish invalid credentials, network errors, service failures; remove plaintext local account fallback and custom token refresh path. Clear account caches and protect against stale async results.
4. If legacy data paths remain, isolate explicitly or disable until migrated; no fake successful live order. Test new auth against emulator and both UI entry points.

## Related audit IDs
FM-001, FM-022, TECH-02, TECH-03, TECH-10, TECH-12. Check the full register for overlap.

## Acceptance gate
All roles authenticate/logout and restore correctly; unauthorized accesses denied; no plaintext credential persistence or fake login. Old data adapters cannot bypass Firebase authorization.

## Execution protocol
Before implementation, read AGENTS.md, PROGRESS.md, MASTER_PLAN.md and relevant docs. Use Superpowers writing-plans to create a file-level task plan in `docs/implementation/plans/phase-02.md`: exact paths, small tasks, tests and expected outputs. Obtain approval; no app changes during planning. Execute only approved scope. Use focused regression tests and verification checklist; update AUDIT_REGISTER.md, FEATURE_PARITY.md and PROGRESS.md with evidence. Stop after this phase; do not assume approval for next phase. Report blockers instead of inventing results.
