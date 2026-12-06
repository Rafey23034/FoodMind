# Phase 01 - Shared architecture and decoupling (detailed plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract a behavior-preserving shared `@foodmind/core` boundary so web/mobile stop importing each other's internals for core logic, while keeping the current MySQL/JWT/local-storage runtime working until later migration phases.

**Architecture:** Move pure contracts, formatting, status/order mapping, validation, selectors, service clients, and Redux slices/thunks into `packages/core` with explicit adapter injection (storage, config/env, navigation, confirmation, location). Keep app-specific rendering/navigation in `apps/mobile` and `apps/web`; leave `packages/ui` for shared visual primitives. Use temporary compatibility re-exports in mobile/web only where needed to avoid a big-bang break.

**Tech Stack:** JavaScript (no TS), npm workspaces, Expo/React Native, React Native Web, Redux Toolkit, Express tests (`node --test`), Jest (`jest-expo`), existing Metro/web export.

**Spec:** `docs/implementation/phases/phase-01-architecture.md` (also governed by `docs/implementation/MASTER_PLAN.md`, `ARCHITECTURE.md`, `FEATURE_PARITY.md`, `AUDIT_REGISTER.md`).

## Global Constraints

- Preserve all existing logical capabilities/routes and role behavior (see `FEATURE_PARITY.md`); no route deletion without parity mapping.
- No Firebase/Auth/Firestore migration in Phase 01; no schema/rules/seed changes; no MySQL removal yet.
- No new framework, no TypeScript migration, no unnecessary abstraction.
- Both apps may depend on `@foodmind/core` and `@foodmind/ui`; apps must not depend on each other's internals in target state.
- Keep Redux state serializable; do not store SDK objects/unsubscribe functions in Redux.
- No destructive commands, no dependency upgrades except minimal workspace wiring required for `@foodmind/core`.
- Small commits/tasks; run focused regression tests after each move.
- Do not claim browser/mobile runtime parity without evidence.

## Review Focus

- Web imports from `@foodmind/mobile/src/*` remain after extraction because Metro alias/re-export was missed (would break Phase 10 cleanup).
- A moved module accidentally imports React Native/DOM globals and breaks `npm run web:build` or Jest.
- Redux slice/thunk move changes action names/state shape and silently breaks persistence hydration.
- Circular dependency between `packages/core` and app packages (`core` must not import `apps/*`).
- Compatibility adapter hides a behavior change (checkout/order mapping/status labels) with no regression test.

## Baseline evidence (Phase 00, 2026-12-06)

- Commands passed: `npm run check` (141 source files), `npm run test:api` (31/31), `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false` (10 suites/160 tests), `npm run web:build` (exported 3.3MB JS bundle).
- Known hotspots: `apps/web/src/routes.js` (33 direct mobile imports), `apps/web/src/workspaces.js` (566 lines), `apps/mobile/src/redux/apiThunks.js` (422 lines), `apps/web/src/Desktop.js` (159 lines), Metro web resolver override in `apps/web/metro.config.js`.
- No local env/firebase config present. Firebase MCP read-only confirmed project `foodmind-d01fc` exists and has one web app; no active Firestore/Storage rules found.

---
### Task 1: Create `packages/core` workspace scaffold (no behavior moves)
- [ ] Write failing test `apps/mobile/tests/core-boundary.test.js` requiring `@foodmind/core`.
- [ ] Run: `npm test --workspace @foodmind/mobile -- --runInBand tests/core-boundary.test.js` (expect FAIL).
- [ ] Add `packages/core/package.json` (`name:@foodmind/core`, private, main index.js) and `packages/core/index.js`.
- [ ] Run same test (expect PASS).
- [ ] Commit `chore: scaffold foodmind core workspace`.

### Task 2: Extract pure domain contracts/utilities
- [ ] Write failing `apps/mobile/tests/order-mapping.test.js` for core `apiOrderToLocal`/`orderStatusLabel`.
- [ ] Run it (expect FAIL).
- [ ] Move pure logic to `packages/core/src/domain/*`; keep mobile original paths as compat re-exports.
- [ ] Run `tests/order-mapping.test.js tests/customer-state.test.js tests/fixes.test.js` (expect PASS).
- [ ] Commit `refactor: extract shared order and catalog contracts`.

### Task 3: Extract API client/service layer with injected config
- [ ] Write failing `apps/mobile/tests/api-client-core.test.js` importing `createApi` from core.
- [ ] Run it (expect FAIL).
- [ ] Extract request logic to core; adapt mobile `services/api.js` with storage/config/fetch injection; preserve method names.
- [ ] Run `tests/api-client-core.test.js tests/api.test.js tests/api-flow.test.js tests/realtime.test.js` (expect PASS).
- [ ] Commit `refactor: move api client core with adapters`.

### Task 4: Extract Redux slices/selectors (state-shape preserving)
- [ ] Write failing `tests/core-redux-exports.test.js` for representative slice exports/action types.
- [ ] Run it (expect FAIL).
- [ ] Move slice logic to `packages/core/src/redux/*`; keep mobile paths as re-exports; no action/type/key renames.
- [ ] Run `tests/core-redux-exports.test.js tests/customer-state.test.js tests/partner-state.test.js tests/fixes.test.js` (expect PASS).
- [ ] Commit `refactor: extract redux slices into core`.

### Task 5: Extract session/thunks/persistence orchestration
- [ ] Write failing `tests/core-session-thunks.test.js` for core exports.
- [ ] Run it (expect FAIL).
- [ ] Move session/thunks/persistence to core with adapters; split `apiThunks` by domain behind stable aggregator exports.
- [ ] Run `tests/core-session-thunks.test.js tests/api-flow.test.js tests/realtime.test.js tests/fixes.test.js` (expect PASS).
- [ ] Commit `refactor: extract session thunks and persistence adapters`.

### Task 6: Rewire web imports to core/ui boundary
- [ ] Add failing `scripts/check-web-core-boundary.cjs` (flags `apps/web/src` imports from `@foodmind/mobile/src`).
- [ ] Run it (expect FAIL on current state).
- [ ] Rewire web imports to `@foodmind/core`/`@foodmind/ui`; keep only documented temporary exceptions if unavoidable; adjust Metro override.
- [ ] Run boundary check + `npm run web:build` (expect PASS / documented exceptions only).
- [ ] Commit `refactor: route web through shared core boundary`.

### Task 7: Final verification and evidence
- [ ] Run `npm run check`.
- [ ] Run `npm run test:api`.
- [ ] Run `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false`.
- [ ] Run `npm run web:build`.
- [ ] Run boundary check.
- [ ] Update `PROGRESS.md`, `AUDIT_REGISTER.md`, `FEATURE_PARITY.md` with actual results; mark Phase 01 complete only if gate passes.
- [ ] Commit docs/evidence.

## Execution handoff
Plan approved by user (2026-12-06). Execute tasks sequentially; do not pause for approval between tasks. After Phase 01 gate passes, proceed to Phase 02.
