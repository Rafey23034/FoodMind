# FoodMind master implementation plan

## Goal
A reliable course demonstration of a Firebase-backed three-role food ordering system on mobile and web, using the existing application and brand. This plan supersedes the earlier MySQL/production roadmap. Antigravity's 24 findings and independent technical audit are tracked in AUDIT_REGISTER.md; the original supplied report is in audits/ANTIGRAVITY.txt. See FEATURE_PARITY.md for route inventory.

## Decisions
Retain Express, JavaScript, Expo, React Native Web, Redux Toolkit, npm workspaces, Gemini and Mapbox. Move shared behavior out of mobile internals; introduce `@foodmind/core`. Replace MySQL and custom tokens with Firebase Firestore and Auth. Use Firestore listeners for real-time reads; server-authoritative mutations go through Express. Use cash on delivery only, fictional onboarding samples, foreground/simulated tracking and simple rider assignment. Keep existing desktop table, filters, role guards, Kanban and UI tokens where useful. No production observability stack, actual identity checks, background tracking, payment gateway, microservices or unrelated full rewrite.

## Sequence and gates
| Phase | Focus | Dependency | Completion gate |
|---|---|---|---|
| 00 | Baseline & planning | None | Current inventory, tests and configuration blockers documented |
| 01 | Shared architecture | 00 | Behavior-preserving extraction; both apps retain build/test baseline |
| 02 | Firebase Auth | 01 | Roles, token verification and logout/session isolation verified; old credential fallback removed |
| 03 | Firestore schema & seed | 02 | Rules, indexes, seed and ownership tests pass in emulator |
| 04 | Catalog and account CRUD | 03 | Stable IDs and backend-backed edits appear across sessions |
| 05 | Order and delivery lifecycle | 04 | Entire Firebase-backed lifecycle works; atomic pricing/assignment and errors verified |
| 06 | Realtime | 05 | All roles receive changes without refresh; no duplicate polling |
| 07 | Mapbox/location | 06 | Explicit simulator and authorized tracking verified; real map if token available |
| 08 | Remaining features | 05–07 | Reviews, points, settings, support, earnings and sample onboarding/proof consistent |
| 09 | Desktop UX | 08 | Audit layout/interaction issues fixed and verified in browser |
| 10 | Parity and cleanup | 09 | All baseline capabilities mapped; retired SQL/WS/local mock paths removed |
| 11 | Final QA and documentation | 10 | Repeatable cross-platform course demo, builds and test evidence |

All phases start unimplemented. See PROGRESS.md for actual status. Phase 01 may use temporary compatibility adapters to preserve the existing baseline. Phases 02–05 intentionally create an intermediate migration state: use an explicit legacy/emulator mode for not-yet-migrated features, or disable those actions with truthful UI; do not mix fake orders and live Firebase data. Cut over fully only after phase 05 is verified. Do not delete old code until replacements pass and phase 10 is approved. Address safety/correctness failures as early as feasible without breaking the approved scope; document any emergency fix.

## Definition of done
A customer on mobile places a server-priced COD order; a restaurant on web receives and accepts it; a rider accepts, verifies pickup and completes delivery; all parties see updates, maps show actual or clearly simulated tracking, earnings and review/reward history reconcile. Repeat with the platform roles swapped. Both apps retain all meaningful baseline capabilities, clear loading/error states and consistent IDs. Setup is repeatable on a clean checkout; no private credentials committed. Firebase cloud access and external provider keys are separate integration checks, not claims made by this pack.
