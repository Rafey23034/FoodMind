# FoodMind - handoff for the remaining work (Phases 06-11 and finishing 04/05 client)

Written 2026-12-06 by the coordinating agent. Audience: another implementing agent (or session). The coordinator will verify against the acceptance criteria in each section. Read `AGENTS.md`, `PROGRESS.md`, `TASK_REGISTER.md` and this file before starting. Standing user authorization in `AGENTS.md` still applies (Firebase project `foodmind-d01fc` only, no billing, no deletes, no public-write rules, no cloud deploy/seed without specific permission).

## 1. Where the project stands

| Phase | State |
|---|---|
| 00, 01 | Complete (baseline, `@foodmind/core`, compat re-exports, web rewired for pure logic). |
| 02 Firebase Auth | Complete on emulators for web. Not verified: live project, native device. |
| 03 Firestore schema/rules/seed | Complete on emulators (rules 28/28, repos 33/33). Not deployed. |
| 04/05 backend | API fully on Firestore + Firebase Auth, emulator-tested. |
| 04/05 client | Agent C0 was rewiring client data layer (core redux/thunks, screens, web call sites) when this was written. CHECK ITS RESULT FIRST (section 2). |
| 06 realtime | Built, not wired: `packages/core/src/services/realtime/**`, `apps/mobile/src/services/firestore*.js`, `apps/mobile/src/hooks/useRealtime*.js`. Rules script 42/42 OK. |
| 07 maps/location | Built, not wired: `apps/mobile/src/components/map/**`, `apps/mobile/src/services/location/**`, `packages/core/src/services/location/**`. Real Mapbox untested (no token). |
| 08 | Not started (AI chat, rewards/vouchers UI, support, earnings polish). |
| 09 | Batch A (CSS/tokens/a11y) done. Batches B-E not started (see `docs/implementation/audit/web-ui-inventory.md`). |
| 10, 11 | Not started. |

Last full green evidence before C0: emulator suite 249/249 (`npm run test:emulator`), API no-emulator 42 pass/14 skip, mobile Jest 17 suites/256 tests, `npm run check`, `npm run web:build`, Playwright e2e of register/login/restore/logout on the web export (customer) and sign-in of seeded rider/partner.

## 2. First steps (do in this order)

1. `git status` and read the diff summary. Nothing has been committed; everything is uncommitted in the working tree. Do not run destructive git commands.
2. Check whether C0 finished: read the end of `docs/implementation/TASK_REGISTER.md` row `C0`. If it still says "Dispatched" and the mobile tests are red, the client rewiring is incomplete. Run:
   - `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false`
   - `npm run check`
   - `node scripts/check-web-core-boundary.cjs`
   - `npm run web:build`
   Fix red tests caused by the in-flight redux refactor (typically missing exports like `placeOrder`, `saveReview`, `toggleMenuItem`, `submitPartnerApplication`, or `state.menu.unavailable` being undefined) before anything else. Finish C0's requirements (section 3.1).
3. Run the emulator suite (section 6) to confirm the API is still green.

## 3. Work packages

Each package lists scope, files, acceptance criteria. Keep changes small; no new frameworks, no TypeScript migration, no broad dependency upgrades.

### 3.1 Finish client rewiring (Phases 04/05 client)
Scope (from the C0 brief):
- No fake orders: remove the local fallback in `packages/core/src/redux/orderThunks.js` (it creates a local order when API status is 0). Checkout failure shows the real API message and keeps the cart.
- One stable `checkoutAttemptId` per attempt (`newCheckoutAttemptId()` from `packages/core/src/contracts`), reused on retry, reset on success or cart change. Send as header `Idempotency-Key` and body `checkoutAttemptId`.
- Confirmed totals come from `POST /orders/quote` / the created order; client `selectBill` is only a labelled estimate.
- Ids are strings (`restaurantId` + `itemId`); remove `Number(...)` conversions in thunks.
- Wire to routes: catalog `/restaurants*`, addresses `/addresses*` (create needs `lat`,`lng`; surface `LOCATION_REQUIRED`/`GEOCODING_UNAVAILABLE`), `/account/profile|settings|favourites*`, partner `/partner/menu*`, `/partner/restaurant`, partner orders `/partner/orders/:id/(accept|reject|ready|delay)`, rider `/rider/*`, applications `/applications`, `/applications/me`, `/applications/demo-approve` (emulator only), orders `/orders*` incl. `PUT /orders/:id/review`, tracking `/orders/:id/tracking` (returns `routeUnavailable` without Mapbox).
- `approvalStatus` from `/auth/me` decides portal vs onboarding. Seeded demo partner/rider (approved) must land in the portal. Currently they open `/partner/onboarding` / `/rider/onboarding` because onboarding state is client-local.
- Split `packages/core/src/redux/apiThunks.js` into `thunks/{customer,partner,rider,common}.js`, keep `apiThunks.js` as a re-exporting barrel.
- Clear ALL per-user caches (addresses, customer, partner, rider, menu, orders, cart owner) on sign-out/account switch.
- Rewards points read: no read route exists. Add `GET /account/rewards` (summary from `rewards.getSummary({userId})` in `apps/api/src/repos/rewards.js`) with an emulator test, and use it.
- API gap: `apps/api/src/utils/serialize-rider.js` drops `simulated` and `updatedAt` from `rider.location`; include them.
Acceptance: Jest all green; `npm run check`, boundary script and `npm run web:build` pass; tests prove: checkout failure keeps cart and reuses attempt id, no local fake order, string ids, approval routing, cache clearing on account switch.

### 3.2 Phase 06 - wire realtime
- Call `attachRealtime(store)` (from `apps/mobile/src/services/firestoreRealtime.js`) once at app start (mobile root and web entry). It starts/stops listeners on `state.auth.user` changes.
- Add `...require('./src/services/realtime/index.js'),` to `packages/core/index.js`.
- Configure rider sinks with `configureRealtimeSinks(...)` using exported `riderOfferFromApi`, `riderDeliveryFromOrder`, `riderHistoryFromOrder` (export them from the rider thunk module).
- Replace the 10s polling (`syncCustomerData/PartnerData/RiderData` intervals in screens/web workspaces) with the hooks `useOrders(role)`, `useOrder(id)`, `useRiderOffers()`, `useDeliveryLocation(id)`, `useRealtimeOrderTracking(id)`. Show loading vs empty vs error vs stale via `describeRealtime`. Deep link to an order older than the list limit must fall back to `GET /orders/:id`.
- Remove `apps/mobile/src/services/realtime.js` (WebSocket client), `apps/api/src/realtime.js`, the `ws` dependency and `attachRealtime` in `apps/api/index.js` ONLY after the listeners are verified in the browser. Stop calling `realtime.notify*` in API services.
- Add `EXPO_PUBLIC_FIRESTORE_EMULATOR` to both `.env.example` files.
- Optional index hardening: `deliveryLocations` composite `(customerId|partnerId|riderId, updatedAt desc)` plus limit; only if needed.
Acceptance: customer sees partner status changes (accept -> preparing -> ready) without refresh in two browser contexts on the emulators; no duplicate listeners after login/logout/account switch (assert via manager state); logout detaches all listeners; Jest realtime suites green; Metro native bundle check: `npx expo export --platform android` (bundle only, temp dir) succeeds.

### 3.3 Phase 07 - wire maps and location
- Replace `DeliveryMap` with `<RouteMap {...routeMapPropsFromOrder(order, tracking, liveRider)} />` (`apps/mobile/src/components/map/RouteMap`) in: `screens/customer/TrackOrderScreen.js`, `screens/restaurant/PartnerOrderStatusScreen.js`, `screens/rider/RiderDeliveryScreens.js`, `apps/web/src/RiderWorkspace.js` (and web customer tracking). Fetch `GET /orders/:id/tracking` on mount and on status change only, not on rider pings. Live rider position from `useDeliveryLocation(orderId)`.
- Rider tracking: one tracker per active delivery (`createTracker` in `apps/mobile/src/services/location`), source = GPS (`expo-location` on native, browser geolocation on web) or the labelled simulator; send = `POST /rider/location` (add a client function). Stop on delivered/cancel/unmount/logout. Foreground only.
- Install `expo-location` with `npx expo install expo-location` (SDK 58) and add the iOS plugin entry to `apps/mobile/app.json`. Add `EXPO_PUBLIC_MAPBOX_TOKEN` to env examples (public `pk.` token only).
- Add a visible, clearly labelled "Simulate delivery (demo)" control for the rider that uses the simulator (`simulated: true`).
Acceptance: with no token the fallback card shows (no invented ETA); simulator moves the pin for customer, partner and rider via Firestore on emulators; marker moves without route refetch; stale badge after 60s; real Mapbox rendering and route is explicitly reported "not verified" unless a token is provided.

### 3.4 Phase 08 - remaining features
- AI chat: server-side Gemini via `apps/api/src/routes/ai.js`/`services/chat.js` (Gemini key is `GEMINI_API_KEY`, absent). Without key return a clearly labelled deterministic fallback (`source: 'fallback'`) and show the label in UI. Chat history stored per user in Firestore via API (centralised, not in screens).
- Rewards/vouchers: rewards screen reads `GET /account/rewards` (3.1); voucher list and redemption at checkout reconcile with server quote totals.
- Reviews: create/edit with server confirmation, account review history screen (list from `GET /orders` with `review`).
- Rider earnings/history from `GET /rider/earnings` (today/week/previousWeek/daily); partner dashboard totals from `/partner/dashboard`.
- Settings, favourites and support screens are real (API-backed or honest static content); document-upload proof metadata only (no storage upload).
Acceptance: no silent failures (every failed call shows a message); totals reconcile with server; fixtures are labelled.

### 3.5 Phase 09 - web UI batches
Follow `docs/implementation/audit/web-ui-inventory.md`. Batch A (CSS/tokens/icons) is done in `apps/web/src/desktop.css` and `packages/ui/**`. Remaining: Step 0 (split `apps/web/src/workspaces.js` into per-role files plus shared helpers `useBase`, page header, logout hook), B (Shell icons/cart badge/palette trigger/`aria-expanded`, DataTable, public pages, `ScreenFrame` h1), C (customer), D (partner), E (rider). Do after 3.1-3.4 stabilise.
Acceptance: Playwright pass at viewports 375, 768, 1024, 1280, 1440, 1920 for customer/partner/rider/public; keyboard-only path; no horizontal scroll; focus visible; contrast >= 4.5:1 text/3:1 controls; check native look of `packages/ui` changes (darker `primaryDark`/`textSecondary`, new input border).

### 3.6 Phase 10 - parity and cleanup
- Walk every row of `docs/implementation/FEATURE_PARITY.md` (58 rows) and mark Verified/Redirected/Removed-with-reason with evidence. Route count is not parity proof.
- Remove: `database/` SQL files and `api:test-db` script in root `package.json`, `apps/api/src/utils/format.js` and `utils/geo.js` if unused, `apps/api/test/helpers/fake-auth.js` leftovers, `services/ai.js` if unused, legacy `services/dispatch.js` worker if you moved it, the WebSocket stack (3.2), web->mobile internal imports (70 allow-listed in `scripts/check-web-core-boundary.cjs`: move shared screens/components into `packages/ui`/`packages/core` or accept adapters, shrink the allow-list), `apps/web/metro.config.js` override, `@foodmind/mobile` dependency from `apps/web/package.json` when safe.
- Delete only confirmed-unreachable modules (grep first).
Acceptance: boundary script allow-list empty or each remaining entry justified in docs; no `mysql`, `jsonwebtoken`, `bcryptjs`, `ws` in manifests or code; all 58 rows accounted.

### 3.7 Phase 11 - final QA and docs
- Rewrite `README.md`, `HANDOFF.md`, `apps/web/README.md` (still describe MySQL and old demo accounts) with clean-checkout setup: Node, `npm ci`, JDK 21, emulator commands, env variables, seed, demo accounts (`customer@demo.foodmind.test`, `partner@demo.foodmind.test`, `partner2@demo.foodmind.test`, `rider@demo.foodmind.test`; password `DemoPass123!`, emulator only).
- Add a root `npm run dev:emulator` (or documented 3-terminal recipe): emulators, seed, API, web.
- Recreate an API smoke script against the emulator (the old MySQL `smoke.js` was deleted).
- Run `docs/implementation/VERIFICATION.md` twice with swapped platforms; record results; update `AUDIT_REGISTER.md` statuses with evidence; list excluded production features.
- Production web export size measurement (`web:build` is a dev-style export; measure before claiming FM-011 resolved).

## 4. Cloud work (coordinator only, needs user permission)
Not done: Firestore database creation (Native mode), Email/Password provider enable, rules/indexes deploy, live seed, Admin credentials (`GOOGLE_APPLICATION_CREDENTIALS` path, never committed), web `apiKey` (`EXPO_PUBLIC_FIREBASE_API_KEY`). Do not deploy or seed without explicit permission. Provide the exact commands in README instead: `npx firebase deploy --only firestore:rules,firestore:indexes --project foodmind-d01fc`.

## 5. Conventions and gotchas (learned the hard way)
- Windows PowerShell: avoid inline `node -e` with backticks/quotes; write a `.cjs` script file under `C:\Users\Syed Hashim Abbas\AppData\Local\Temp\opencode\` and run it. Many repo files use CRLF; regex edits must normalise `\r\n` first (`replace(/\r\n/g,'\n')` then write back with `\r\n`).
- `packages/core` is CommonJS. ESM broke Jest. Mobile compat files are ESM re-exports of core deep paths (`@foodmind/core/src/...`).
- `node_modules/@foodmind/core` is an npm workspace link (a junction); if missing, run `npm install` (no new deps needed).
- Never run `npm run api:test-db`.
- JDK 21 is required for the Firestore emulator. A portable copy is at `C:\Users\Syed Hashim Abbas\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2` (temp dir; re-download Temurin 21 if gone). Use: `$env:JAVA_HOME='...'; $env:Path="$env:JAVA_HOME\bin;$env:Path"`.
- Emulator tests must run sequentially (`--test-concurrency=1`) on one emulator because rules tests wipe Firestore. Parallel agents must use separate port sets via a copied `firebase.json` with absolute rules path.
- Web needs CORS origins: the API allows localhost/127.0.0.1 on 8081, 8082, 19006 by default (`CORS_ORIGINS`). Serve the web export on 8082.
- Redux state stays serializable; no tokens/passwords in Redux or storage; listeners live outside Redux.
- Core exports must be added to `packages/core/index.js`; check for name collisions with `node -e "require('./packages/core')"`.
- Missing Mapbox/Gemini keys must not block unrelated work.

## 6. Verification commands (what the coordinator will run)
```
npm run check
node scripts/check-web-core-boundary.cjs
npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false
npm run test:api
npm run test:emulator          # needs JAVA_HOME set to JDK 21; Auth+Firestore emulators; sequential
node --test packages/core/tests
npx firebase emulators:exec --only firestore --project foodmind-d01fc "node apps/mobile/tests/realtime-rules.emulator.js"
npm run web:build              # with EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR=true EXPO_PUBLIC_API_URL=http://localhost:3001 for emulator runs
```
Browser e2e recipe (emulators): `npx firebase emulators:start --only auth,firestore --project foodmind-d01fc`; with `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` run `node firebase/seed/seed.js` then `node apps/api/index.js`; build web with the env above and serve `apps/web/dist` on 8082 (static server with SPA fallback to `index.html`); drive with Playwright. Each phase gate requires evidence from these, not source review.

## 7. Reporting
For each package report: files changed, commands run with pass/fail counts, behaviours verified in a browser (and which were not), audit IDs/parity rows affected, new blockers. Update `PROGRESS.md`, `AUDIT_REGISTER.md`, `FEATURE_PARITY.md` and `TASK_REGISTER.md`. Mark tests not run, failed or blocked explicitly. An emulator test is not a live cloud test, a dev export is not a production size.

## 8. Suggested order and size (cheapest path to a defensible course demo)
1. 3.1 finish client rewiring (largest, unblocks everything).
2. 3.2 realtime wiring for order screens only.
3. 3.3 maps/tracking wiring with the simulator (token optional).
4. 3.4 only items needed for the demo: rewards read, review edit, labelled AI fallback.
5. 3.7 docs + demo recipe; 3.6 only the SQL/WebSocket removals; 3.5 Step 0 and B only if time remains.
