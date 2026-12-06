# Verification and course demo acceptance

## Commands from supplied source snapshot
Run `npm ci` only if lockfile matches; inspect Node/Expo requirements (API script uses `--env-file-if-exists`, so verify actual Node support). `npm test` runs mobile Jest and API node tests; `npm run test:api`; `npm run check`; `npm run web:build`; `npm run api`; `npm run web`; `npm start`. `npm run android` requires SDK/toolchain. Confirm commands in current package.json. Avoid legacy SQL reset script. No tests were executed by this workspace-pack creator.

## Verification matrix
| Area | Minimum check |
|---|---|
| Auth | Three roles login/register/logout; invalid credentials distinct from service error; refresh/restart; switch accounts; reject forged role/resource access |
| Rules | Emulator authorized scoped reads; deny unauthenticated and unrelated users; deny direct privileged mutations; Admin route authorization tests |
| Catalog | Two seeded restaurants, edits propagate, duplicate names distinct IDs, unavailable item cannot order, historical receipts unchanged |
| Checkout | Correct server quote, note/options/address persisted, empty cart rejected, outage retains cart, double-submit/retry creates one order |
| Partner | Only owned store/orders; accepting toggle, accept/reject/preparation/ready/delay; preview non-mutating |
| Rider | Eligible offers, two riders racing one offer (one winner), pickup verification, proof fixture, delivery completion once, reconciled earnings |
| Realtime | Three independent browser profiles or emulator/mobile sessions; no manual refresh; unsubscribe/logout; reconnect catches up; no duplicate listeners |
| Maps | Explicit simulation; foreground permission denial handled; correct route/markers, stale location, no marker before assignment, stop updates on terminal delivery |
| Secondary | Review failure retains input; review editing, rewards once, voucher redemption, preferences, support, onboarding statuses truthful |
| Web UX | Browser at 1920x1080, 1440x900, 1366x768, 1024x768, 768x1024, 390x844; headings, grids, keyboard focus, contrast, filters, deep links, reload, errors |
| Mobile | Native navigation and equivalent capabilities; test real emulator/device where available, otherwise label blocked; no source-only claim of runtime parity |
| Cleanup | Search for obsolete mysql2/SQL/WS/fallback/direct app imports; confirm no active references, builds and tests |

## Cross-role demo script
Use fictional seeded accounts in isolated Firebase emulator or explicitly approved project. Customer mobile: AI recommendation -> select restaurant/dish -> add options -> checkout quote + note -> COD order. Restaurant web: see incoming order instantly -> accept and set prep time -> mark ready. Rider mobile: receive eligible offer -> accept -> verify pickup -> show explicitly labelled simulated motion or permission-based foreground GPS -> complete delivery. Customer web/mobile: marker and statuses update, final receipt, review. Partner sees completed order; rider earnings reconcile. Repeat with alternate platform roles. Verify account data remains isolated throughout.

Test negative paths: API unavailable, quote price changed, duplicate submission, unrelated ID, wrong pickup code, expired offer, listener reconnect, direct delivery deep link, denied location permission. No failed operation should appear successful. Use no actual sensitive documents.

## Evidence discipline
For each test record command, environment (source-only / unit / emulator / local browser / native / cloud), timestamp, exit code, assertion and any blocker. Save screenshots/log excerpts in a local ignored or sanitized evidence folder if appropriate. A demo fallback test cannot establish Firestore correctness. Dev bundle size is not production size; measure exported build before optimizing. Verify actual CSS contrast pairs; WCAG normal text generally 4.5:1, large text 3:1; evaluate non-text contrast separately. No blanket assertion of WCAG compliance. Keep phase gates open if required checks cannot run. No claim of commercial readiness.
