# Consolidated audit register

FM-001-024 are from the user-supplied Antigravity report (original text in `audits/ANTIGRAVITY.txt`). TECH rows summarize earlier independent review and selected static anchors, not newly executed tests. Some overlap intentionally; resolve shared root causes once. All statuses open until implementation verification. Old browser verification was in offline demo mode apart from the reported API login failure; it is not evidence of Firebase behavior. Source evidence and severity can be reclassified after baseline. Phase assignments are proposed, not completed.

| ID | Issue | Target phase | Acceptance / fix | Prior evidence | Status |
|---|---|---|---|---|---|
| FM-001 | Login 500 shown as invalid credentials; health DB error | 02 | Structured Auth/API errors; distinguish credentials and outage; health readiness | Browser in old environment; 2026-12-06 source: API health/DB check in apps/api/src/app.js, auth still MySQL/JWT (apps/api/src/services/auth.js) - runtime repro not run | Open (evidence) |
| FM-002 | Cart delivery instructions discarded | 05 | Persist note in cart and server order; visible at checkout | Browser | Open |
| FM-003 | Contrast failures in shared tokens | 09 | Accessible text/fill variants; measure pairs on both apps | Source/math | Open |
| FM-004 | Local-only menu/store edits and price/name mismatch | 04,05 | Firestore CRUD + IDs + server quote | Source; 2026-12-06: menu/local persistence and client/API checkout path confirmed (storage/persistence.js, redux/apiThunks.js) | Open (evidence) |
| FM-005 | Tablet sidebar cascade overflow | 09 | Fix media-query cascade and duplicate address UI | Browser | Open |
| FM-006 | Missing h1 on adapted screens and blind grid | 09 | Semantic headings and intentional desktop layouts | Browser | Open |
| FM-007 | Customer/partner polling and duplicate requests | 06 | Role-scoped Firestore listeners, remove old intervals | Source; 2026-12-06: polling/realtime thunks still present (components/rider/useRiderRealtime.js, redux/apiThunks.js) | Open (evidence) |
| FM-008 | Onboarding local files and partner 404 | 04,08 | Backend application/restaurant provisioning, fixture files, truthful status | Mixed | Open |
| FM-009 | Review fire-and-forget and no API history | 08 | Await save, sync/edit server reviews, consistent points | Source | Open |
| FM-010 | Rider Today earnings disagree with table; chart missing | 08,10 | Calculate visible real/labelled fixture totals; restore chart | Browser | Open |
| FM-011 | Monolithic dev JS bundle | 09,11 | Measure exported build; split only if supported/useful | Dev measurement; 2026-12-06 web export build produced ~3.3MB JS bundle (apps/web/dist/_expo/static/js/web/index-4ae1a317aeb5d0a4ce6737ba42f2140d.js) | Open (evidence) |
| FM-012 | Recommendation grid gap, hidden Add, misaligned cards | 09 | Dynamic grid; always visible Add, aligned footers | Browser | Open |
| FM-013 | Duplicate nav icons and misleading notifications | 09 | Distinct icons and accurate in-app notifications | Browser | Open |
| FM-014 | AI idle border, silent Add, missing secondary Add, volatile history | 08,09 | Shared chat state; per-user history, feedback and selectable recommendations | Browser | Open |
| FM-015 | Duplicate Settings; misleading support chat | 08,09 | Actual settings; label support accurately | Browser | Open |
| FM-016 | Nested review filters and singular grammar | 09 | Inline filters and shared plural helper | Browser | Open |
| FM-017 | Mixed order IDs, false rider pin, review CTA | 07,08,09 | Shared formatter; show valid rider; edit review CTA | Browser | Open |
| FM-018 | Seven-step rider desktop flow, hardcoded ETA/address/status | 07,09 | Consolidate presentation while retaining stages/deep links; use real data | Browser | Open |
| FM-019 | Duplicate logout, contradictory onboarding, buried availability | 04,09 | Server-derived approval; one logout; prominent availability | Browser | Open |
| FM-020 | Menu reorder conflicts with sort/filter; repeated saves | 04,09 | Server-backed order and disable reorder when view is sorted/filtered | Source/mixed | Open |
| FM-021 | Mobile web filter fold, wrong drawer edge, shortcut clutter | 09 | Collapsed filter UI; left drawer; coarse pointer adaptations | Browser | Open |
| FM-022 | Storage races and delivery reload missing loading | 02,06 | Account isolation, session sync, resource loading; scoped listeners | Source; 2026-12-06: session/cart/orders local persistence and session bootstrap confirmed (storage/persistence.js, redux/session.js); runtime race not reproduced | Open (evidence) |
| FM-023 | Public page flow/style rough edges | 09 | Clear role labels, signup, link/pill styling | Browser | Open |
| FM-024 | Reduced motion, small controls, asset gaps, 404 | 09 | Reduced motion, usable targets, fixture imagery, role search, truthful recovery | Browser | Open |
| TECH-01 | Authenticated checkout can fall back to local order on unreachable API | 05 | No fake success; retain cart; explicit fixture mode only | Prior/source; 2026-12-06 confirmed fallback to local placeOrder on unreachable API (redux/apiThunks.js) | Open (evidence) |
| TECH-02 | Local credential persistence / custom JWT fallback secrets | 02 | Firebase Auth only; no password persistence; verify ID token | Prior/source; 2026-12-06 confirmed bcrypt/jsonwebtoken/MySQL API + local account/session storage (apps/api/src/services/auth.js, mobile data/accounts.js) | Open (evidence) |
| TECH-03 | Global menu/order state and insufficient account scoping | 02–06 | Scope all queries/caches and enforce resource authorization | Prior/source | Open |
| TECH-04 | Idempotency Map and Date.now retry key | 05 | Stable per-attempt key + transaction/unique document | Prior/source | Open |
| TECH-05 | Hardcoded rider location and proof not uploaded | 07,08 | Foreground permission or labelled simulation; private rider proof | Proof lifecycle and ownership pass in emulators | Proof upload implemented; device walkthrough pending |
| TECH-06 | One restaurant/name-based IDs; independent cart price | 04,05 | Multiple restaurants, stable IDs, immutable snapshots and quote | Prior/source | Open |
| TECH-07 | Web imports mobile internals and resolver swaps | 01,10 | Neutral shared modules; platform adapters; remove direct dependency | Prior/source; 2026-12-06 confirmed web package depends on mobile and 33 direct mobile imports in apps/web/src/routes.js + resolver override in apps/web/metro.config.js | Open (evidence) |
| TECH-08 | Multi-responsibility files and duplicated platform logic | 01,09,10 | Feature-based split; common validation/hooks/formatting/statuses | Prior/source; 2026-12-06 confirmed large mixed files (web workspaces.js 566 lines, mobile apiThunks.js 422 lines) | Open (evidence) |
| TECH-09 | Local-only profiles/favourites/vouchers/support and reward balance | 04,08 | Persist scoped data; server-authoritative ledger and support | Prior/source | Open |
| TECH-10 | Session refresh race, stale async responses, persistence failures | 02,06 | SDK-managed auth and lifecycle cleanup; handle storage errors | Prior/source | Open |
| TECH-11 | Missing dedicated web regression suite; silent render errors | 09,11 | Focused browser regression tests and basic diagnostic logging | Prior/source | Open |
| TECH-12 | Insecure defaults / broad CORS / localhost configuration | 02,11 | Explicit env and origin configuration appropriate for demo; no privileged secrets in client | Prior/source; 2026-12-06 confirmed CORS * in apps/api/src/app.js; localhost env examples; no local env files present | Open (evidence) |

### Independent repair evidence (latest archive, 2026-12-06)
- FM-007: attached Firestore listeners and removed order-screen polling from active clients; source only, full live-flow verification pending. Legacy socket server retained.
- FM-004 / TECH-03: prior server CRUD migration retained; live catalogue/menu bindings added for the currently exposed storefront. Full multi-restaurant UX remains incomplete.
- FM-002 / TECH-01: server-only checkout already present in latest archive; stable attempt and account/cart change guards strengthened. Delivery note displayed from server on partner/rider views.
- FM-009: existing review API rewiring retained; reward-ledger read and customer reward refresh integrated.
- FM-010: rider earnings now refreshed on delivered-order snapshots; UI redesign excluded.
- FM-017 / TECH-04: shared map integration uses assigned rider position with freshness and simulation metadata; no real Mapbox token or device test.
- TECH-07/08: shared logic retained; 69 allow-listed web-to-mobile imports remain.
- No issue promoted to runtime-verified/closed solely from this repair; local gates blocked by missing dependencies. See REPAIR_REPORT.md.
