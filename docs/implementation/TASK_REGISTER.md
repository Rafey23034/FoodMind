# Task ownership and dependency register

Parallel execution mode (user-approved 2026-12-06). Phase numbers and acceptance gates are unchanged; independent tasks from different phases may run concurrently when file ownership is disjoint.

## Rules
- The coordinating agent alone: edits shared interfaces (`packages/core/index.js`, root/app `package.json`, lockfile), Firebase cloud operations/deploys, merges, `PROGRESS.md`/`AUDIT_REGISTER.md`/`FEATURE_PARITY.md` final entries, and phase gate verification.
- Subagents edit only files in their "Owns" column and report results; they do not run cloud operations, 
pm install`, or git commands that change history.
- Isolation: agents run in the main checkout with strictly disjoint file ownership (git worktrees would lack the uncommitted changes and 
ode_modules`).
- Never run 
pm run api:test-db`.
- Firestore emulator needs JDK 21: `$env:JAVA_HOME='C:\Users\Syed Hashim Abbas\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2'`.

## Dependency graph
01 -> 02 -> 03 -> 04 -> 05 -> {06, 07} -> 08 -> 09 -> 10 -> 11 (phase gates). Prep work may overlap earlier phases but does not close a gate.

## Register
| ID | Workstream | Phase(s) | Owns | Depends on | Status |
|---|---|---|---|---|---|
| T1 | Shared architecture | 01 Tasks 4-5 | `packages/core/src/redux`, `storage`, mobile redux/storage | none | Complete |
| T2 | Firebase prep | 02/03 | `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `firebase/**` | none | Complete (rules tests 28/28 on emulator) |
| T3 | Web UI audit | 09 prep | `docs/implementation/audit/web-ui-inventory.md` | none | Complete |
| T4 | Order contracts | 05 prep | `packages/core/src/contracts/**`, `packages/core/tests/**` | none | Complete (40/40) |
| T5 | Web rewiring | 01 Task 6 | `apps/web/src/**` imports, boundary script | T1 | Complete (coordinator) |
| P2-API | API Firebase auth | 02 | `apps/api/src/{middleware,routes/auth.js,services/auth.js,app.js,config.js,errors.js,realtime.js}`, `apps/api/test/auth*` | contract in `plans/phase-02.md` | Complete (46 pass/1 skip; emulator 1/1) |
| P2-CLIENT | Client Firebase auth | 02 | core session/auth/services/storage, mobile services/redux/storage/screens/auth/tests, `apps/web/src/{Desktop,Onboarding,PublicPages}.js` | contract in `plans/phase-02.md` | Complete (256 mobile tests; web e2e on emulator) |
| P3-REPOS | Firestore repositories | 03 groundwork / 04-05 | `apps/api/src/repos/**`, `apps/api/test/repos-*` | T2, T4 | Complete (33/33 on emulator) |
| R1 | Port catalog/addresses/account/partner menu+store/applications/chat/ai | 04 | routes catalog,addresses,ai, new account/partnerMenu/partnerStore/applications, repos catalog/addresses/users/applications/favorites/settings, app.js mounts | P2, P3 | Complete (61 emulator tests) |
| R2 | Port orders/partner orders/maps/reviews/rewards | 05, 08 | routes orders,partner,maps, repos orders/reviews/rewards, serialize-orders | P2, P3 | Complete (85 emulator tests) |
| R3 | Port rider/dispatch/offers/location | 05, 07 | routes rider, repos riders/dispatch, realtime.js (minimal) | P2, P3 | Complete (64 emulator tests) |
| C0 | Client data-layer rewiring to new API (04-05 client): core redux/thunks split, checkout idempotency, no fake orders, string ids, onboarding/approval routing, screens and web call sites | 04, 05 | `packages/core/src/redux/**`, core services/domain, mobile redux/services/data/screens/components (call sites), `apps/web/src/**` except `desktop.css`, mobile tests | R1-R3, P2 | Repair applied; full gate blocked |
| P6 | Firestore realtime subscription manager, adapters, hooks (new files) | 06 groundwork | `packages/core/src/services/realtime/**`, mobile `services/firestore*`, `hooks/useRealtime*` | R2, R3 | Groundwork previously tested; integration wiring applied; latest runtime gate blocked |
| P7 | Mapbox route map adapters + location/simulator (new files) | 07 groundwork | `apps/mobile/src/components/map/**`, `services/location/**`, `packages/core/src/services/location/**` | R2, R3 | Groundwork previously tested; map and labelled simulation integration applied; native GPS/Mapbox runtime unverified |
| W | Web batch A: CSS/tokens/a11y | 09 batch A | `apps/web/src/desktop.css`, `packages/ui/**` | T3 | Complete (check/boundary/web build pass; mobile gate to re-run after C0) |
| NEXT | Wire P6/P7 into screens after C0; Phase 08 remaining features; Phase 09 batches B-E; Phase 10 cleanup | 06-10 | per area | C0 | Waiting |










Repair follow-up: execute DEMO_SETUP.md gates locally. See REPAIR_REPORT.md. Do not mark client, realtime or maps complete solely from static checks.
