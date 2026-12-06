# Implementation progress

Prepared for source snapshot `655211e01f24f5f9d6978ca54396b9b16b9ead6e` (FoodMind-main.zip). This file was initialized with no completed phases; Phase 00 baseline evidence was captured on 2026-12-06. Audits are prior evidence, not migration verification.

## Standing authorization (user-approved, 2026-12-06)
- Phase 00 reviewed and approved by user.
- Phase 01 plan approved by user.
- User granted standing approval to implement Phases 01-11 autonomously without pausing for approval between phases/tasks/routine technical decisions (including plan refinement, code review, refactors, verification).
- User authorized Firebase MCP/CLI work for existing project `foodmind-d01fc` only: repo Firebase config, Firestore free-tier setup, Email/Password Auth, collections/indexes, restrictive security rules (test then deploy appropriately), fictional seed/demo data, client/Admin SDK integration with authorized credentials, and emulator use. Forbidden: different Firebase project, paid billing enablement, deleting existing cloud data, publicly writable rules, exposing private credentials.
- If a credential is unavailable: document exact config required and continue independent work. Missing Mapbox/Gemini keys must not block unrelated work.
- Stop only for true blockers: missing credential unobtainable in authorized environment, paid-billing requirement, irreversible data deletion risk, no meaningful independent work remains, or a decision that would fundamentally change approved scope.

## Parallel execution (user-approved 2026-12-06)
Phases keep their numbers/gates; independent tasks may run concurrently via subagents with disjoint file ownership. See `TASK_REGISTER.md` for the ownership/dependency register. Coordinator owns shared interfaces, cloud operations, integration and gate verification.

Current phase: **04–08 client integration repair — source changes made; full runtime gate blocked**
Next action: install dependencies on the original machine and run the gates in DEMO_SETUP.md. Read REPAIR_REPORT.md before further implementation.

| Phase | Status | Evidence / blockers |
|---|---|---|
| 00 | Complete (approved) | Baseline evidence captured 2026-12-06; see session log. |
| 01 | Complete (gate passed 2026-12-06, see session log) | Core package with domain/contracts/api client/redux/persistence; compat re-exports in mobile; web rewired for pure logic; remaining web->mobile imports allow-listed (70). |
| 02 | Complete on emulators (web); live/native unverified | See 2026-12-06 Phases 02-05 log. |
| 03 | Complete on emulators; cloud deploy pending permission | Rules 28/28, repos 33/33. |
| 04 | Backend previously tested; client repair applied | Latest full mobile/API/emulator gate not run successfully (dependencies unavailable). |
| 05 | Backend previously tested; client repair applied | Latest archive already removed fake-order fallback; checkout race protection strengthened. Full lifecycle unverified. |
| 06 | Wiring applied, not gate-verified | Shared subscription manager attached; legacy client polling removed from order screens. Runtime gate blocked. |
| 07 | Map and simulation wiring applied, partial | Real Mapbox and foreground GPS unverified; native GPS dependency/integration not completed. |
| 08 | Partial | Image uploads integrated and emulator-tested; remaining Phase 08 gates are tracked separately. |
| 09 | Existing batch A retained; redesign excluded | No visual redesign in repair. |
| 10 | Deferred | Legacy SQL artifacts/socket server and remaining presentation adapters retained until runtime verification. |
| 11 | Partial | Local Firebase demo guide added. Complete cross-role browser/native testing pending. |

## Known prerequisites / blockers
- Verify current checkout and installed OpenCode version; existing user changes/config must be preserved.
- Firebase project `foodmind-d01fc` exists (MCP read-only confirmed 2026-12-06, ACTIVE, projectNumber 347353228551, one Web app `1:347353228551:web:20dcec2e48d64752af51a2`). Auth provider/Firestore DB/indexes/rules/Admin credentials/emulator config not fully verified.
- `firebase.json`, `.firebaserc`, Firestore rules and indexes are present in the latest archive. No cloud rules deployment or Firebase project inspection performed during this repair.
- No local `.env` files for `apps/api`, `apps/web`, `apps/mobile`. Mapbox/Gemini keys not supplied. Do not block unrelated work.
- Legacy SQL reset script exists (`npm run api:test-db`); do not run. `api:smoke` needs isolated configured backend.

## Session log

### 2026-12-06 - Phase 00 baseline inspection (approved)
- Date / commit / phase: 2026-12-06 / `655211e` (`main`, dirty workspace contains pre-existing planning overlay files; no app runtime code changed during baseline) / Phase 00.
- Scope and approved plan: Read AGENTS/implementation docs, loaded relevant Superpowers skills (`using-superpowers`, `writing-plans`, `foodmind-verification`, `brainstorming` for scoping), inspected checkout/tests/config, inspected Firebase MCP read-only, updated baseline docs, prepared Phase 01 plan. No app code changes. Phase 00 and Phase 01 plan later approved by user; standing approval granted for Phases 01-11.
- Changed files (this session, docs/planning): `AGENTS.md`, `docs/implementation/PROGRESS.md`, `docs/implementation/FEATURE_PARITY.md`, `docs/implementation/AUDIT_REGISTER.md`, `docs/implementation/plans/phase-01.md`.
- Tests / checks (local, 2026-12-06):
  - `node -v` -> `v26.13.1` (exit 0)
  - `npm -v` -> `11.20.0` (exit 0)
  - `npm run check` -> checked syntax/local imports/assets in 141 source files (exit 0)
  - `npm run test:api` -> 31 tests passed, 0 failed (exit 0)
  - `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false` -> 10 suites passed, 160 tests passed (exit 0)
  - `npm run web:build` -> Expo web export succeeded; `dist/_expo/static/js/web/index-4ae1a317aeb5d0a4ce6737ba42f2140d.js` ~3.3 MB, CSS ~28 KB (exit 0)
- Manual browser/mobile evidence: Not run. No browser/emulator/device walkthrough executed this session. Web export build succeeded but is not runtime/browser interaction evidence.
- Audit IDs and parity evidence (baseline only; statuses remain Open unless fixed later): FM-001/TECH-12 confirmed by source inspection (API health/CORS/MySQL-JWT shape). FM-004/TECH-03 confirmed by local persistence/menu/order shape. FM-007 confirmed by realtime/polling thunks presence. FM-011 measured by export bundle (~3.3 MB). FM-022/TECH-01/TECH-02 confirmed by session/storage/api thunk source inspection. TECH-07/TECH-08 confirmed by web direct mobile imports + large mixed-responsibility files. Feature parity inventory corrected to current checkout counts (web route entries 54 / unique paths 54; mobile route constants 65); 58-row logical capability table retained. No parity row runtime-verified.
- Cloud changes: None. Read-only Firebase MCP inspection only. Authenticated as `bsse23084@itu.edu.pk`. Read-only `firebase_update_environment` used to select active project `foodmind-d01fc` for inspection (non-destructive). Confirmed project active and web app present; `firebase_get_sdk_config(web)` returned public config. No active Firestore/Storage rules found via MCP. No deploy/init/rule write/billing/seed actions.
- Known blockers/decisions: No firebase.json/.firebaserc; no local env files; API still MySQL/custom JWT/bcrypt/ws with CORS `*`; frontend has no Firebase SDK; Auth/Firestore/Admin/emulator/Mapbox/Gemini runtime unverified. Web depends on mobile internals and Metro override (TECH-07); large mixed-responsibility files (TECH-08).
- Gate status: Phase 00 passed/approved by user. Phase 01 plan approved; implementation in progress.
- Next: continue Phase 01 Task 1 (`docs/implementation/plans/phase-01.md`).

## Session log template (append per phase)
- Date / commit / phase:
- Scope and approved plan:
- Changed files:
- Tests: command, environment, exit status, result:
- Manual browser/mobile evidence:
- Audit IDs and parity rows updated:
- Cloud changes (if explicitly authorized):
- Known blockers and decisions:
- Gate status: passed / failed / blocked; reason:
- Next recommended command/action:

### 2026-12-06 - Phase 01 shared architecture (gate passed) + parallel prep
- Scope: Phase 01 Tasks 1-6 per `plans/phase-01.md`, executed with one coordinator and four subagents (T1 redux extraction, T2 Firebase config/rules/seed, T3 web UI audit inventory, T4 order contracts).
- Delivered: `packages/core` (CommonJS) with domain (catalog, partnerOrders, orderStatus, orderMap, userKey, format, riderRequests), contracts (pricing, status transitions, checkout attempt), api client, Redux slices/thunks/session/store/persistence with injected deps (`configureCoreRedux`); mobile files are compat re-exports. `apps/web` now imports pure logic, slices and selectors from `@foodmind/core` (31 import lines rewired). Remaining 70 web->mobile imports (screens, components, navigation, store/session/thunks, api adapter, asset-bearing data) are allow-listed by `scripts/check-web-core-boundary.cjs` and tracked for removal in Phases 09-10.
- Not done in Phase 01 (explicitly deferred): splitting `workspaces.js` into per-role files (web UI batch "Step 0", `audit/web-ui-inventory.md`); splitting `apiThunks.js` by responsibility (thunks are rewritten in Phases 04-05 against Firestore, so a split now would be thrown away).
- Evidence (local, 2026-12-06): `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false` -> 14 suites / 188 tests pass; `npm run test:api` -> 31/31; `node --test packages/core/tests` -> 40/40; `npm run check` -> 142 files OK; `node scripts/check-web-core-boundary.cjs` -> OK (70 allow-listed); `npm run web:build` -> exported, JS ~3.3 MB, CSS ~28 KB. Browser smoke (Playwright, static `dist` on :8099): landing page rendered, 0 console errors. No role-flow browser walkthrough yet.
- Firebase prep (no cloud changes): `.firebaserc`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `firebase/seed`, `firebase/tests`. Firestore emulator needs JDK 21 (machine had 17): portable Temurin 21 unzipped under the user temp dir, used via JAVA_HOME for the process only. `npx firebase emulators:exec --only firestore --project foodmind-d01fc "node --test firebase/tests/firestore.rules.test.js firebase/tests/seed.test.js"` -> 28/28 pass. Installed deps: `firebase@13.4.0` (mobile), `firebase-admin@14.5.1` (api), dev `firebase-tools@15.38.1`, `@firebase/rules-unit-testing@6.0.0`.
- Cloud changes: none. Rules/indexes not deployed.
- Audit: TECH-07 partially addressed (pure logic decoupled; screens still imported); TECH-08 not yet addressed. Statuses remain Open until Phases 09-10.
- Gate: Phase 01 passed (importable from both apps, no new cross-app deps, evidence recorded).

### 2026-12-06 - Phases 02-05 backend (parallel agents) + Phase 02/03 gates
- Scope: Phase 02 (Firebase Auth) API + client; Phase 03 Firestore schema/rules/repos; Phase 04/05 API routes ported from MySQL to Firestore (catalog, addresses, account/favourites/settings, partner menu+store, applications with simulated approval, quote/checkout/orders/cancel/reviews/rewards, partner order management, rider status/location/offers/pickup/delivered/earnings, order maps with truthful "route unavailable"). Agents: P2-API, P2-CLIENT, P3-REPOS, R1, R2, R3 (disjoint ownership, see TASK_REGISTER.md).
- Removed: custom JWT/refresh/bcrypt auth, MySQL driver (`mysql2`), `apps/api/src/db.js`, MySQL services, plaintext client account store (`data/accounts.js`, `users.json`), `api/test/smoke.js` (rewrite in Phase 11), temporary legacy-id bridge. `database/` SQL files and `api:test-db` script remain until Phase 10 cleanup.
- Evidence (local, 2026-12-06): `npm run test:emulator` (Auth+Firestore emulators, JDK 21, sequential) -> 249 tests / 249 pass (API routes + repos + rules + seed + core contracts). `npm run test:api` (no emulator) -> 42 pass, 14 skipped (need emulator), 0 fail. Mobile Jest 17 suites / 256 tests pass. `npm run check` 146 files OK. `npm run web:build` OK with and without emulator env.
- Browser gate (Playwright, web export + API + Auth/Firestore emulators, seeded demo users): customer registered from /sign-up -> landed on /home; full page reload restored session; Log Out dialog -> /sign-in; protected /orders redirected to /sign-in when signed out; sign-in with wrong password showed "Email or password is incorrect."; correct password signed in; seeded rider and partner signed in and routed to their portals. Firestore `users/{uid}` profile with role created by the API. No console errors on the registration path.
- Phase 02 gate: PASSED on emulators for web. NOT verified: live Firebase project sign-in (no web API key / provider status unverified), native app on a device/emulator, partner/rider approved state skipping onboarding (rider/partner portals still open `/onboarding` because onboarding state is still client-local; fixed in Phase 04 client rewiring).
- Phase 03 gate: PASSED on emulators (rules 28/28, repos 33/33, seed idempotent). Not done: Firestore database/rules/indexes deployment to `foodmind-d01fc` (requires specific permission; database creation status unverified).
- Phases 04/05: backend routes done and emulator-tested; client still uses local slices/thunks for menu, profile, onboarding, favourites, checkout fallback. Open: remove the local fake-order fallback in `orderThunks`, rewire thunks to the new routes and string ids, address creation needs lat/lng (no Mapbox token), realtime still legacy WebSocket (Phase 06).
- Cloud changes: none.
- Next: client rewiring workstreams for 04/05 (customer/catalog+checkout, partner menu/store/orders/onboarding, rider flows) in parallel with disjoint ownership, then Phase 06 (Firestore listeners) and 07 (Mapbox/location) in parallel.



### 2026-12-06 — independent non-UI repair of latest FoodMind.zip
- Scope: client wiring, account/checkout integrity, Firestore subscriptions, shared map integration, rewards and authenticated AI, emulator documentation. No cloud changes, source-control operations, dependency upgrades or styling redesign.
- Latest archive already contained the split core thunks and server-backed checkout; did not redo that migration.
- Evidence: dependency-free core and rider serialization tests **46 passed, 0 failed**; custom TypeScript parser/relative import check **378 JavaScript files, 0 diagnostics**; boundary check **passed, 69 allow-listed imports**. The custom parser does not substitute for Metro/Babel/Jest.
- Full `npm ci` blocked by npm registry DNS failure; offline install also blocked (uncached packages). `npm run check` missing Babel parser; mobile Jest and web export missing installed executables. API command returned 12 pass / 6 fail (module-loading failures) / 11 skip. Emulator command missing Firebase CLI. No runtime/browser/native/live tests executed in this repair environment.
- See REPAIR_REPORT.md for exact scope, limits, and next actions. No phase newly marked complete.


### 2026-12-06 - Cloud integration pass (Firebase `foodmind-d01fc`), working tree `FoodMind-repaired`
Scope: configure web/mobile/Express for the live project, finish remaining functional integrations, verify the three-role lifecycle on the cloud project, remove obsolete MySQL/WebSocket code. No visual design/CSS change; `apps/mobile` changes are functional only. Billing stays off. Nothing is committed.

**Cloud verification (live `foodmind-d01fc`, API on the live project, no emulator variables)**
- Firebase MCP: active project `foodmind-d01fc`, billing "No", web app registered, Firestore rules deployed (same file as `firestore.rules`, 9,604 vs 9,603 characters = trailing newline). Email/Password sign-in works (4 demo users signed in through the Identity Toolkit REST API). Admin SDK credentials load from a key outside the repo (`GOOGLE_APPLICATION_CREDENTIALS` in git-ignored `apps/api/.env`); no secret was printed or committed.
- Seed: `firebase/seed/seed.js --cloud` now creates demo Auth users with the Firestore profile's UID and a `role` claim (needs `FOODMIND_DEMO_PASSWORD`; existing Auth users and documents are never overwritten). Result: 4 Auth users created, 0 documents created, 27 already present. Admin check: 4 Auth users, claims equal Firestore roles. Unit tests added (fake Auth object).
- Lifecycle (scripted, live): customer quote -> order at the second restaurant (Spice Route Kitchen, Rs. 1,130) -> same checkout attempt id returned the same order -> other restaurant's partner got 403 -> partner accept/ready -> rider online + location -> offer -> accept -> wrong pickup code 400 -> pickup -> delivered; customer rewards +20, rider earnings Rs. 120.
- Browser (Playwright on the production web export, live Firebase): customer signed in, home shows both restaurants and dishes from each with the restaurant name; Spice Route page shows only its menu; cart uses Spice Route's own delivery fee; order placed through the UI; the open tracking page changed live (accepted, ready, rider assigned, picked up with a labelled simulated rider and ETA, delivered) with no reload and no console error. Partner portal (Spice Route partner) shows its own name and rating. Rider portal: offer arrived live, accepted in the UI, active delivery advanced through pickup and cleared on delivery. The interactive Mapbox GL map rendered on the rider's delivery page (canvas, 3 markers). Voucher applied at checkout: total Rs. 650 -> Rs. 550 (server quote), removing it restored Rs. 650.
- Real foreground GPS (web build with `EXPO_PUBLIC_RIDER_LOCATION=gps`, Chromium geolocation granted): the rider's position reached Firestore with `simulated: false`, the customer's tracking data followed the position as it moved, and a stationary rider stayed "fresh" through the new 31 s keep-alive.
- Vouchers and support tickets on the live project: redeem 100 points -> Rs. 100 voucher (points 100 -> 0), quote discounted by Rs. 100; customer and rider support tickets created and listed.

**Code changes**
- Multi-restaurant browsing/ordering: catalog loads every restaurant and menu (API read + one realtime menu listener per restaurant); `selectCatalogRestaurants/selectRestaurantById/selectDishById`; the checkout venue is the cart's restaurant, a cart holds one restaurant (adding from another starts a new cart); Home/Restaurant/Search/Dish/AI/Compare/Cart/Checkout/Order placed (mobile and web) use the dish's or order's restaurant instead of the bundled Urban Bites constant; partner portal/store/menu use the partner's own store.
- Vouchers: `POST/GET /account/vouchers` (transactional redeem of 100 points, ledger entry `redeem_{voucherId}`), `voucherId` in quote/checkout, picker and discount row at checkout (mobile and web), Rewards screen redeems on the server; the device-local demo voucher and `reports` were removed.
- Support tickets: `POST/GET /support/tickets` (`supportTickets`, owner read-only in rules; optional `orderId` only for a participant), `useSupportTickets` hook used by Help & Support and the rider support screen.
- Foreground GPS: `expo-location` (+ config plugin, no background location), `riderLocation` adapter, browser or device provider, permission checked before going online, resumes after reload; labelled simulation stays the default.
- Bugs found and fixed by this pass: stale emulator test for the "ping cannot turn a rider online" rule; stale `partner-screens` mock; a lost `${active.distanceKm}` interpolation on the rider delivery screens; seed demo address identical to Spice Route's coordinates (0 m route); online riders not reporting after a reload; stationary browser GPS going stale; checkout "not accepting orders" message naming the wrong restaurant.
- Removed: WebSocket server/client (`apps/api/src/realtime.js`, `apps/mobile/src/services/realtime.js`, their tests, `ws` dependency), MySQL schema/seed/reset/test scripts and the `api:test-db` script (the three ERD images are kept in `database/` with a README note).

**Evidence (fresh, this machine, Windows, Node 26.13.1, JDK 21 for the emulators)**
- `npm run check`: 175 files OK. `node scripts/check-web-core-boundary.cjs`: OK (70 allow-listed imports remain).
- `node --test packages/core/tests/*.test.js`: 41 pass, 0 fail. `npm run test:api` (no emulator): 53 tests, 38 pass, 0 fail, 15 skipped (emulator-only).
- `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false`: 28 suites, 476 tests, 0 failures.
- `npm run test:emulator` (Auth + Firestore emulators, sequential): 254 tests, 254 pass, 0 fail, 0 skipped.
- `npm run web:build`: exported (JS about 4.5 MB as exported by the dev-oriented Expo export; not a measured production size).

**Not verified / remaining limitations (honest list)**
- Gemini: the key authenticates but every generate call returns 403 "free tier not available for this project, set up billing". Live Gemini replies are NOT verified; the app and API fall back correctly (API 502, clients show labelled "Local suggestions"). Needs a key from a project with API access, or billing approved by the owner.
- Native Android/iOS: never run (no device or emulator here); `expo-location` native permission flow and the mobile layouts are verified only through Jest and the shared React Native Web code. Mobile and web were tested together only in the sense that they share the same screens and core.
- Support tickets are verified by emulator tests, a live API call and a hook test; the Help & Support form itself was not clicked in a browser. Support tickets are stored only (no staff console).
- Still incomplete: proof-of-delivery uploads (metadata/URL only), shared AI chat history, partner reviews route, structured opening hours, web UI Phase 09 batches B-E, the 70 allow-listed web->mobile imports (Phase 10), production bundle measurement, an API smoke script, and row-by-row updates of `FEATURE_PARITY.md` / `AUDIT_REGISTER.md`.
- Demo data on the live project: 2 restaurants, 4 demo accounts, a handful of delivered demo orders, rewards entries, one unused Rs. 100 voucher and 2 demo support tickets. Mapbox permanent geocoding is off by default (`MAPBOX_PERMANENT_GEOCODING=1` opts in; needs the account entitlement).
- Stray files at the root of `FoodMind-repaired` (`emulator_current.png`, `map.png`, `firestore-debug.log`, `orders.test.js`, `partner-orders.test.js`, `reviews.test.js`) came with the archive and were not touched.

### 2026-12-06 - Image uploads with multer (backend only)
- Added `multer@^2.5.0` to `@foodmind/api`. New `POST /api/v1/uploads/images?kind=menu|store|avatar|proof` (one file in the `image` field, JPEG/PNG/WebP, 2 MB default limit, role per kind, real image-signature check, random file names, extension from the detected type) and `GET /uploads/...` static serving (`nosniff`). Files are stored on the API's disk (`UPLOAD_DIR`, git-ignored) because Cloud Storage for Firebase needs the paid plan. Details, error codes and limitations: `UPLOADS.md`.
- Also removed the unused legacy MySQL `db` block from `apps/api/src/config.js` and the `DB_*` lines from `apps/api/.env.example`.
- Evidence: `apps/api/test/uploads.test.js` 9/9 (written first, red before the implementation; a deliberate mutation of the content check made a test fail, then restored); `npm run test:api` 62 tests, 47 pass, 0 fail, 15 skipped (emulator-only); `npm run test:emulator` 263/263; `npm run check` OK. Live check on `foodmind-d01fc` with real Firebase sign-in: partner menu upload 201 and the file fetched back (200, `image/png`, `nosniff`), customer upload 403, fake image 400 `INVALID_IMAGE`, no token 401, rider proof upload 201 and its URL matches the `proofPhotoUrl` rule. Test images were deleted afterwards.
- Not done: no app screen calls the endpoint yet; menu, store and profile routes do not accept an image URL field yet (only `proofPhotoUrl` accepts a link); uploads are public by unguessable link and not cleaned up.

### 2026-12-06 - Material UI frontend integrated into the Firebase codebase (web only)
Scope: bring the MUI desktop redesign (built on the old pre-Firebase tree) into the current code, make it work against Firebase, and remove duplication. `apps/mobile`, `apps/api` and `packages/core` were not changed by this step.

**What was merged**
- New: `apps/web/src/muiTheme.js`, `apps/web/src/mui/{CustomerScreens,PartnerScreens,RiderScreens}.js`. Replaced by the MUI versions: `Desktop.js`, `Shell.js`, `PublicPages.js`, `shared-adapters.js`, `MenuEditor.js`, `RiderWorkspace.js`, `desktop.css`. `workspaces.js` and `DiscoveryDetails.js` were 3-way merged (both sides had edits). Added `@mui/material`, `@mui/icons-material` (9.6.0), `@emotion/react`, `@emotion/styled` to `@foodmind/web`.
- **Not carried over:** `mui/webCompat.js` (local-storage menu, fake partner transitions, local order notes), `mui/useWebOrders.js` (10 s polling) and `mui/StitchRouteMap.js` (drew an invented route and a hard-coded "Est. 20-30 min"), and the "Demo Simulation Control" that advanced real orders locally. The screens now use the real core selectors/thunks (Firestore listeners, server quote, server-side partner transitions and menu writes) and the shared `LiveOrderMap` (interactive Mapbox + rider position).
- Re-added to the new customer screens what the redesign did not know about: several restaurants (venue, photo/symbol, prep time, delivery fee and open state per restaurant; dish cards show the dish's own restaurant), server-priced checkout, reward vouchers (picker + discount row), the cart's restaurant at checkout and on the confirmation page, and the server-saved delivery note.
- Removed duplication: the old `Browse`, `Bill`, `CartPage`, `CheckoutPage`, `MenuPage`, `PriceEditor`, `ProofPage` in `workspaces.js` (dead once routes pointed at the MUI pages); 29 redundant mobile-screen references in `routes.js` (a mobile screen is only a fallback when no web page exists) and about 80 unused imports; `apps/web/index.js` no longer imports the mobile `App` (the legacy "former browser layout" and `EXPO_PUBLIC_WEB_DESKTOP_ENABLED` were removed). Web to mobile internal imports: 70 before, 49 now (`scripts/check-web-core-boundary.cjs`).

**Bugs found by running it (fixed)**
- Dish cards showed the active restaurant's name instead of the dish's own (Urban Bites dishes labelled Spice Route Kitchen).
- Partner portal/menu used the raw profile name (empty until the store loads) and fell back to "FoodMind Kitchen"; they now use the merged partner profile.
- Checkout showed no server price and ignored vouchers; track page polled every 10 s and offered a local demo simulator.
- Copy: "Persisted Instructions" renamed.

**Evidence (live `foodmind-d01fc`, API on the live project, production web export served on :8082, Playwright)**
- Real sign-in through the new MUI form for customer, partner and rider. Customer: Home lists both restaurants with correct dish labels; cart and checkout use the cart's restaurant; voucher Apply took Rs. 650 to Rs. 550 (server quote); order placed through the UI with a delivery note ("Call on arrival", stored on the server); the open tracking page followed accepted, ready, rider assigned, picked up and delivered with no reload, with the interactive map (2 markers, 3 with the rider) and the saved note. Cancelling an unassigned voucher order released the voucher. Partner: Live Orders board showed the real orders, accepting one in the UI moved it to Preparing on the server; Menu Management toggled availability and edited a price inline (written to Firestore; both restored afterwards). Rider: Go Online, live offer, accept, 4-digit pickup PIN, "Confirm Order Delivered" all through the UI; Earnings (7 trips, Rs. 840) matched `GET /rider/earnings`. Reused mobile screens (Rewards, Help, Profile, My Orders) render inside the new shell; a support ticket was submitted through the browser form (`SUP-Q70KNT`). Console errors: 0 (the only error ever seen was the expected 502 when Gemini is blocked).
- `npm run check` 175 files OK; boundary check OK (49); `node --test packages/core/tests` 41/41; `npm run test:api` 62 tests, 47 pass, 0 fail, 15 skipped (emulator-only); mobile Jest 28 suites / 476 tests pass; `npm run web:build` exports (JS about 5.4 MB, larger than before because MUI is bundled). The emulator suite was not re-run for this step (no backend or core change; it passed 263/263 after the upload work).

**Not verified / remaining**
- No automated web UI tests exist; the checks above are manual browser runs. Android/iOS untouched and still never run on a device.
- Dispatch rule seen while testing (not changed): a rider whose offer expires is excluded from that order, so with one rider an expired offer leaves the order unoffered.
- Cart note is kept in memory (as on mobile): a full page reload before checkout loses it.
- The web still reuses 49 mobile paths (screens such as Rewards/Help/Profile/onboarding, `usePartner`, `useRider`, realtime hooks, data helpers) and a build-time file swap in `apps/web/metro.config.js`. Moving those shared pieces into `packages/ui` / `packages/core` (so the apps depend only on the packages) is the next DRY step and touches mobile imports and tests, so it was not done here.
- Delivery-proof photos in the rider UI are still local only; the new `POST /uploads/images?kind=proof` endpoint is not wired in.
### 2026-12-06 - Shared code moved to `packages/ui`, cart saved in Firebase, dispatch re-offer fix
Scope: remove the web-to-mobile dependency, persist the cart per customer, fix the single-rider dispatch dead end.

**What changed**
- 144 files that both apps use (screens, components, hooks, services, Redux compat modules, data, assets, theme) moved from `apps/mobile/src` to `packages/ui/src` with their relative layout kept; the Metro and Babel setup moved to `packages/ui/metro/`. `apps/web` no longer depends on `@foodmind/mobile`; mobile keeps only `App.js`, navigation and mobile-only screens/components. `scripts/check-web-core-boundary.cjs` now fails on any import between apps, or from a package into an app (a deliberate violation was caught, then removed).
- Cart: the customer's cart is stored in Firestore `carts/{uid}` through `GET/PUT/DELETE /api/v1/cart` (customer role). The client saves (debounced, and when the app goes to the background) only after the server cart was loaded successfully; a non-empty server cart wins on sign-in; an empty one is filled from a non-empty local cart.
- Dispatch: a rider who declined is never re-offered the order; a rider whose offer only expired is tried again after the riders who had no offer yet, once `OFFER_REOFFER_AFTER_S` (default 60) has passed.
- New `docs/implementation/ENVIRONMENT.md` explains the `.env` files and what sharing them shares.

**Evidence**
- `npm run check` 175 files OK; boundary check OK (309 files); `node --test packages/core/tests` 48/48; `npm run test:api` 67 tests, 47 pass, 0 fail, 20 skipped (emulator-only); mobile Jest 28 suites / 476 tests; `npm run test:emulator` 278/278 (includes `cart.test.js` 5, dispatch 19; cart and dispatch tests were red before the code).
- Web export builds (4.6 MB JS); Android export bundles (1607 modules, Hermes bytecode 6.8 MB), so both apps resolve the moved files.
- Live `foodmind-d01fc` through the production web export and a real browser: demo customer added a dish, the server cart showed it, and a fresh browser profile (empty local storage) that signed in got the same item back in the header and cart page. The test cart was cleared afterwards.

**Not verified**
- Native app on a device/emulator (only a bundle export). No automated web UI tests. The cart note is still in memory. Dispatch re-offer was tested on the emulator, not live.

### 2026-12-06 - Image upload integration completed
- Web and mobile use the existing Multer endpoint for menu images, restaurant branding, customer/rider avatars and optional rider proof. Firestore stores references; identity and business documents remain fixtures. See [UPLOADS.md](UPLOADS.md).
- Private proof stays through realtime updates and is visible to its uploader after delivery. Emulator tests exercise upload, refusal of another rider's proof, completion and history readback.
- Verification: `npm test` (476 mobile and 49 standalone API tests passed; 20 emulator-only entries skipped there), `npm run test:emulator` (282 passed), source and workspace boundary checks, web export and Android export. No browser/device upload walkthrough or cloud write was performed.

### 2026-12-06 - Text input spacing
- Increased field height and padding for shared mobile inputs, regular web inputs, and compact Material UI text fields. No route or behavior changes. Source check and web export passed; visual checks were not run.

### 2026-12-06 - Web button label contrast
- Fixed the shared link style that overrode the white text on the `/account` support button and other primary link buttons. Material UI primary filled buttons now use the shared action colors (white text contrast: 5.23:1 default, 5.48:1 hover). Web export passed; no browser walkthrough was run.
