# FoodMind - repository instructions

## Mission and scope
FoodMind is a university course project, not an enterprise launch. Preserve its customer, restaurant partner and rider capabilities, warm brand, mobile navigation and npm monorepo. Improve correctness, DRY architecture and desktop UX. Do not rebuild from scratch. Use JavaScript, Expo/React Native, React Native Web, Redux Toolkit, Express, Firestore, Firebase Authentication, Gemini and Mapbox. MySQL is being retired; no real payment gateway or actual identity verification is needed.

## Standing authorization (recorded 2026-12-06)
- User reviewed and approved Phase 00 and the Phase 01 plan.
- User granted standing approval to implement Phases 01-11 autonomously without pausing for approval between phases/tasks/routine technical decisions (including plan refinement, code review, refactors, and verification).
- User authorized Firebase MCP/CLI work for existing project `foodmind-d01fc` only: repo Firebase config, Firestore free-tier setup, Email/Password Auth, collections/indexes, restrictive security rules (test then deploy appropriately), fictional seed/demo data, client/Admin SDK integration with authorized credentials, and emulator use.
- Forbidden: different Firebase project, paid billing enablement, deleting existing cloud data, publicly writable security rules, exposing private credentials.
- If a credential is unavailable: document exact config required and continue independent work. Missing Mapbox/Gemini keys must not block unrelated work.
- Stop only for true blockers: missing credential unobtainable in authorized environment, paid-billing requirement, irreversible data deletion risk, no meaningful independent work remains, or a decision that would fundamentally change approved scope.

## Parallel execution mode (recorded 2026-12-06)
- User approved parallel subagent execution (3-4 concurrent) for the remaining phases. Phase numbers and gates are unchanged; independent tasks from different phases may overlap.
- The coordinating agent owns shared interfaces (`packages/core/index.js`, `package.json`s, lockfile), Firebase cloud operations/deploys, integration and phase gate verification, and final docs. Subagents edit only files assigned in `docs/implementation/TASK_REGISTER.md` and never run cloud operations or `npm install`.
- Isolation is by strictly disjoint file ownership in the main checkout (worktrees would miss uncommitted changes/node_modules). Review each agent's result and run integration tests at workstream boundaries.
- Keep `docs/implementation/TASK_REGISTER.md` current so agents do not duplicate work.

## Start every session
1. Read `docs/implementation/PROGRESS.md` and `MASTER_PLAN.md` in that directory. Inspect git status and current files; the baseline snapshot is not necessarily the current tree.
2. Read the specific phase file in `docs/implementation/phases/`, relevant rows in `AUDIT_REGISTER.md`, and applicable feature rows in `FEATURE_PARITY.md`. Consult `FIREBASE.md`, `ARCHITECTURE.md`, `VERIFICATION.md` or `SOURCE_BASELINE.md` as needed. Do not load the entire audit into context for every task.
3. Use installed Superpowers skills: `using-superpowers`, `brainstorming` for unresolved decisions, `writing-plans`, `executing-plans`, `test-driven-development`, `systematic-debugging`, `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch` as applicable. Existing decisions are approved design direction. Use sequential execution unless independent tasks truly benefit from subagents. No fabricated skill execution.
4. Standing authorization is recorded above. `/foodmind-plan` refines plans; `/foodmind-run` is compatible but not required for already-authorized phases. Do not pause at phase boundaries for permission unless a real blocker requires user input. If dependencies are unfinished, report blockers rather than skipping gates.

## Non-negotiable engineering rules
- Both apps depend on `@foodmind/core` and `@foodmind/ui`, never on one another's internals in the target architecture. Extract pure logic before replacing presentation. Keep native and browser adapters separate; share feature behavior, not every visual component. No new framework, TypeScript migration or unnecessary abstractions.
- Firebase project is `foodmind-d01fc`. Check MCP's active project before cloud operations. MCP is a development tool, not the runtime SDK. Prefer local emulators for tests. No destructive cloud operations, billing changes, production-rule deployment or live seed writes without specific permission. Never log or commit private credentials. Existing OpenCode MCP and plugins must remain intact.
- Firebase Auth provides identity; Express validates ID tokens and enforces roles/ownership. Firestore is authoritative for persistent domain data; Redux is a cache and UI state. Privileged mutations use Express/Admin SDK; deny inappropriate direct client writes. Scope listeners and cached data by user and role; detach on logout/account switch.
- Server computes prices and validates IDs/status transitions. Stable checkout attempt ID; atomic order creation and rider acceptance. Never convert failed real orders into successful local orders. No implicit demo fallbacks. Explicit fictional seed data and simulation are allowed; distinguish them from real operations.
- Use Mapbox for map/route display and ETA; Firestore for authorized location synchronization. Foreground permission-based GPS or labelled fictional simulation only. No unnecessary background location collection. No sensitive real documents; use fixtures/emulator or approved storage.
- Preserve existing logical capabilities and deep links where possible. Consolidation is allowed with explicit parity mapping and redirects. Do not treat a route count as proof of feature parity. No superficial redesign; fix accessibility, responsive behavior and feedback.
- Preserve user changes. Use small changes, inspect actual code and existing tests, write focused regression tests. No force pushes, destructive git commands, broad dependency upgrades or unrelated edits. Ask before merging/pushing or deploying. Use worktrees only if appropriate and approved.

## Existing commands (verify against package.json before running)
Root: `npm ci` (when lockfile matches), `npm run api`, `npm run web`, `npm start`, `npm test`, `npm run check`, `npm run test:api`, `npm run web:build`. API default 3001; web default 8082. Android: `npm run android` requires native toolchain. Legacy `npm run api:test-db` resets a SQL test DB; do not run automatically. `npm run api:smoke` needs an explicitly isolated configured backend. New commands may be documented as migration progresses.

## Completion and handoff
Report files changed, commands and actual results, behavior verified, audit IDs resolved, parity impact, blockers and the next recommended phase. Record these in PROGRESS.md and update the audit/parity tables. Mark tests not run, failed or blocked explicitly. A source review is not a browser test, a dev bundle is not production size, and an emulator test is not a live cloud test. Do not claim completion when required gates fail. Keep docs synchronized with actual behavior.
