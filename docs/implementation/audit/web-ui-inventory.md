# Web UI inventory - Phase 09 prep (docs only)

Snapshot: 2026-12-06, read-only inspection of `apps/web/src/*.js`, `desktop.css` (406 lines), `packages/ui/**`, and the original report `docs/implementation/audits/ANTIGRAVITY.txt` (FM-003 through FM-024). Line numbers refer to this snapshot and will drift as Phase 01 Task 6 and Phases 05-08 edit the same files. Re-grep before executing. Nothing was built, run or browser-tested. All findings are source review plus WCAG contrast arithmetic, not browser evidence.

## 1. Facts that shape the plan

- `workspaces.js` (566 lines) holds customer, partner and rider pages in one file: Browse, Cart, Checkout, Orders, Menu, Account, Addresses, History, Reviews, Proof and WorkspaceLayout. Disjoint file ownership across roles is impossible until it is split. The split is Step 0 below.
- `desktop.css` is a single 406-line file with 3 duplicate `@media (max-width:1023px)` blocks and 4 duplicate `@media (max-width:700px)` blocks. Later rules override earlier ones (FM-005 is one such case). Only one agent can safely own it. Other batches get their own CSS files imported from their JS.
- There is no `prefers-reduced-motion` rule and no CSS animation or transition at all in `desktop.css`. The web build has no motion to remove today. The reduced-motion work is a defensive guard plus the native `react-native-reanimated` `FadeIn` uses (see FM-024).
- `.fw-success-card` (`workspaces.js:532`) has no CSS rule, so OrderPlaced renders unstyled.
- `useBase()` (`path.startsWith('/partner/preview')`) is copy-pasted 9 times: `workspaces.js` L55, 122, 155, 212, 369, 387, 439 and 478, and `DiscoveryDetails.js:17`. Local helpers `safeId`, `esc`, `money`, `date` and `contains` are also duplicated.
- The logout dialog flow exists 4 times: `Shell.js:98-99` (a hand-built Modal that bypasses `confirmLogout`), `workspaces.js:396`, `workspaces.js:539` and `RiderWorkspace.js:83`. The mobile Store and Profile screens add a fifth in their `ScreenFrame` footer.
- Bundle: `apps/web/dist` holds one JS file of 3,271 KB plus 27 KB of CSS. This is the FM-011 baseline from an existing export. Re-measure with a fresh `npm run web:build` in Phase 09 or 11 before any splitting.
- `apps/web/package.json` already lists `@foodmind/core`. `scripts/check-web-core-boundary.cjs` exists and flags any line containing `@foodmind/mobile/src/`.

## 2. Contrast arithmetic (FM-003)

Computed with the WCAG relative-luminance formula. Targets: 4.5:1 for normal text, 3:1 for large text, icons and UI boundaries.

| Pair (current token) | Ratio | Status |
|---|---|---|
| white on `primary` #FA542B (`.fw-primary`, AppButton primary) | 3.30 | fail |
| white on `primaryDark` #E44722 | 4.02 | fail |
| `primaryDark` on `primaryLight` (active nav, kickers, badges) | 3.62 | fail |
| `primaryDark` on white / on `background` (links) | 4.02 / 3.88 | fail |
| `textSecondary` #807873 on white / background / inputBackground / primaryLight | 4.33 / 4.17 / 4.09 / 3.89 | fail |
| `success` #239B66 on white (and as text on `successLight`) | 3.53 | fail |
| `danger` #D64747 on white / on `dangerLight` | 4.33 / 3.82 | fail |
| `warning` #F2A53B on white | 2.05 | fail |
| `info` #3B7DD8 (focus ring) on white / `background` | 4.11 / 3.96 | pass (needs 3:1 only) |
| `border` #ECE7E2 vs white | 1.23 | fail for input and control boundaries (needs 3:1) |
| `primary` #FA542B vs white as icon or large text | 3.30 | pass at 3:1 |

Candidate replacements (computed, not yet adopted):

| Candidate | Ratio | Use |
|---|---|---|
| `#C83714` | 5.23 on white (white text on it: 5.23) | filled primary button, `.fw-primary` |
| `#C23614` | 4.93 on primaryLight, 5.48 on white, 5.29 on background | `primaryDark` text and links |
| `#68605B` | 6.15 on white, 5.54 on primaryLight, 5.81 on inputBackground | `textSecondary` |
| `#187A4E` | 5.34 on white, 4.78 on successLight | success text |
| `#B73A3A` | 5.03 on dangerLight (white on it: 5.71) | danger text |
| `#9A5B00` | 5.43 on white, 4.87 on warningLight | warning text |
| `#8F887F` | 3.5 on white | input and control border |

Recommended approach: keep `primary`, `success` and `warning` for decorative fills, icons and borders. Add new text and fill variants (`primaryAction`, `successText`, `warningText`, `dangerText`, `textMuted`, `controlBorder`). Retune only `primaryDark` and `textSecondary` in place. Native uses these tokens too (`apps/mobile` uses `COLORS.warning` and `COLORS.success` as text colour, for example `RiderWorkScreens.js:49,53`). Native therefore needs a visual check after any change.

## 3. Audit finding to code mapping

Legend: **Fix** = the specific small change. **Batch** = owner (see section 4). **Now** = purely presentational, safe before Phases 05-08.

### FM-003 Contrast tokens (Batch A, Now)
- `packages/ui/theme/colors.js:3-30`. Add the new tokens from section 2. Do not remove existing names.
- `packages/ui/components/AppButton.js:8,57-58`. Primary and danger use `COLORS.white` on `COLORS.primary` / `COLORS.danger`. Switch the fills to `primaryAction` / a darker danger. Native check required.
- `desktop.css` selectors to repoint to the new tokens:
  - L21 `a`
  - L35 `.fw-primary`
  - L46-47 `.fw-error`
  - L56 `.fw-header-context`
  - L65 nav `aria-current`
  - L174, L177, L180 kickers
  - L267 `.fw-muted`
  - L330 `.fw-badge-accent`
  - L205 auth tab current
  - L367-369 onboarding steps
- `Desktop.js:149-153` generates the `--fm-*` CSS variables from `COLORS`, so new tokens appear automatically as `--fm-<name>`.
- Add `--fm-controlBorder` to input, select and textarea borders (L23-26). Do not apply it to decorative panel borders.

### FM-005 Tablet sidebar cascade (Batch A, Now)
- `desktop.css:141` (`.fw-sidebar-delivery{display:none}` inside the ≤1023 block) is overridden by `desktop.css:176` (`display:grid`, same specificity, later).
- Same bug: L139 `.fw-sidebar-brand{padding-inline:0}` is overridden by L173 `padding:20px 8px 14px`.
- **Fix:** move the L173-179 `.fw-sidebar-*` base rules above L135, or add a second `@media (max-width:1023px){.fw-sidebar .fw-sidebar-delivery{display:none}.fw-sidebar .fw-sidebar-brand{padding-inline:0}}` after L179.
- **Duplicate address UI:**
  - `workspaces.js:76-79` renders a "Deliver to" `.fw-panel` on every Browse page, in addition to the sidebar box (`Shell.js:86`).
  - Fix: reuse the existing `.fw-home-location` class (hidden above 1023, shown below it) for non-home pages and move the "Ask FoodMind AI" link into the page-head actions. This is a JS change in `workspaces.js` (Batch C).
  - Checkout's "DELIVERING TO" card (`workspaces.js:170`) is transactional and stays.
- Collapsed rail: the cart count lives in the nav `<span>` (`Shell.js:70`), which L137 hides, so the count is invisible at ≤1023. **Fix:** render the count as a badge outside the span (Batch B, `Shell.js`), plus a header cart link with a badge at ≤700.

### FM-006 Missing h1 and blind grid (Batches B, C, D, E)
- **Root cause 1.** The web `ScreenFrame` (`shared-adapters.js:9-19`) destructures no `title`, so every mobile screen reused by web renders no heading.
- **Fix 1.** Destructure `title` and render a `PageHeader` with `<h1 className="fw-page-title">`. The web breadcrumb already shows the title (`Shell.js:92`). Batch B.
- Pages still using mobile screens through `routes.js` (the ones that need the h1 fix, then dedicated layouts):

| Role | Screens |
|---|---|
| Customer | OrderDetails, OrderPlaced, TrackOrder, RateOrder, Help, EditProfile, Rewards |
| Partner | PartnerOrderStatus, NewOrder, PreparingOrder, Store, EditStore, PartnerStatus |
| Rider | all of `RiderDeliveryScreens`, RiderProfile, RiderRate, RiderSupport, RiderEdit and Documents, registration |

- **Root cause 2.** `desktop.css:130` forces `.fw-shared-content` into 2 columns for TrackOrder, RiderToPickup, RiderToCustomer and PartnerOrderStatus, and L158 overrides to 1 column at ≤700.
- **Fix 2a (Now, Batch A).** Delete L130 and the `.fw-screen .fw-shared-content` entry at L158. Delete the arbitrary `min-height:680px` at L129. Cap `.fw-shared-content` at about 720px so single-column RN screens do not stretch. This is the interim state.
- **Fix 2b (after data phases).** Dedicated web components:
  - Track (Batch C): details left, map and ETA right.
  - PartnerOrderStatus (Batch D): items and actions left, customer and rider right.
  - Rider delivery workspace (Batch E).
- Hand-written web pages with no `<h1>` (all fixable by `PageHeader`, section 5):

| Page | Location | Current heading |
|---|---|---|
| Home | `workspaces.js:75` (`!home` guard) | h2 at L81 |
| Cart | `workspaces.js:128` | h2 |
| Checkout | `workspaces.js:170,173,178` | h2s only |
| Account / Settings | `workspaces.js:392,399` | h2 |
| Addresses | `workspaces.js:448` | h2 |
| Customer reviews | `workspaces.js:493` | none (partner variant has h1 at L489) |
| AI chat | `DiscoveryDetails.js:110` | h2 |
| Menu editor | `MenuEditor.js:39` | h2 |
| ProofPage | `workspaces.js:509` | h2 |
| Not-found / error states | `Desktop.js:34` `Recovery`, plus `<p>` fallbacks at `workspaces.js:508,544`, `MenuEditor.js:19`, `DiscoveryDetails.js:31,63` | h2 or bare `<p>` |

- Pages that already have an h1: Orders (L230-231), Overview (L292), Menu (L357), History (L469), partner Reviews (L489), Dish (`DiscoveryDetails.js:38`), Compare (L65), Onboarding (`Onboarding.js:67`), RiderJobs (`RiderWorkspace.js:51`), Earnings (L119), Landing and Welcome.
- `<h1>` is copy-pasted as a hand-written `<header className="fw-page-head">` in about 10 places. DRY into `PageHeader` (TECH-08).

### FM-011 Bundle (evidence only)
- Baseline: 3,271 KB JS from `apps/web/dist`. Metro (`metro.config.js`) uses the mobile config. All routes are statically imported in `routes.js:1-33` and `workspaces.js:1-35`. The `react-native-reanimated` and Mapbox/DeliveryMap imports likely dominate.
- Action: run a fresh export, record the size, and only then decide whether lazy-loading `DeliveryMap` and the rider routes is supported by the toolchain. No code change is planned. Batch ownership is not needed. This is a coordinator measurement (Phase 09 or 11).

### FM-012 Home grid, hidden Add, misaligned cards (Batch A CSS, Now. Batch C JS)
- **Hidden Add:** `desktop.css:133` sets `.fw-secondary-action{opacity:0}` under `(hover:hover)` and reveals it on `.fw-dish:hover`. It is used at `workspaces.js:100` (search and restaurant list). Fix: delete L133. The button stays visible. Keyboard users already get `:focus-within`. Add `.fw-secondary-action` to the card flow (below) so it is not an orphan.
- **Blank 4th slot:** `.fw-home-grid` is fixed `repeat(4,…)` (L231, L252, L259) and `workspaces.js:71` slices recommended to 4, so 3 recommended leaves a gap. Fix: `grid-template-columns:repeat(auto-fit,minmax(220px,1fr))`. This replaces the 3 media overrides at L252 and L259. Do the same for `.fw-card-grid` (L82, L134, L144, L164) with `auto-fill`.
- **Misaligned footers:** `.fw-home-card-body{flex:1}` and `.fw-home-card-foot{margin-top:auto}`. For `.fw-dish` (L84) use `grid-template-rows:auto 1fr auto` so Add sits at the bottom.
- **Silent Add:** home Add (`workspaces.js:94`) announces at L103, below the grid and below the fold. Fix: move the `role="status"` message above the grid or make it a sticky toast (Batch C).
- **Restaurant detail:** menu rows render the dish name as an `aria-pressed` button (`workspaces.js:99`). It looks secondary and has no link to `/dishes/:id`. Fix: keep the button for the preview pane but add a "View dish" link (Batch C).

### FM-013 Duplicate nav icons and notifications (Batch A icons, Batch B Shell)
- `Shell.js:13-15`:
  - Customer Account uses `'user'`, mapped to `document` at L70, and shares it with My Orders.
  - Partner Overview and Store both use `store`.
  - Rider Profile uses `document`, the same as History.
  - Notifications uses `info` (L82).
- `packages/ui/components/Icon.js:3-21` lacks user, bell and dashboard icons. **Fix:** import `faUser`, `faBell`, `faTableCellsLarge` (or `faGauge`) from `@fortawesome/free-solid-svg-icons` and add `user`, `bell`, `dashboard` keys (Batch A). Then in `Shell.js` remove the `'user' ? 'document'` ternary, set Partner Overview to `dashboard`, Account to `user`, Notifications to `bell` (Batch B).
- Same file, add `aria-hidden` handling: `Icon` has no accessibility props (see icon roles in section 5).
- **Notifications accuracy (depends on Phases 06 and 08).** `Shell.js:100-106` is a static summary built from local redux (rider offer, active delivery, 5 customer orders, a partner link). There is no unread state. After Phase 06 realtime lands, drive it from the same listeners and show a count badge only when real. Until then, relabel to "Updates" and keep the empty copy.

### FM-014 AI page (Batch C, after Phase 08)
- **Idle border:** `desktop.css:325` `.fw-ai-match{border:2px solid primary}` is always applied (`DiscoveryDetails.js:117`). Fix: add the accent class only when `picks.length>0`.
- **Silent Add:** `DiscoveryDetails.js:123` dispatches `addItem` without feedback. Fix: local `added` state, a `role="status"` line plus "View cart" link (copy the pattern at `DiscoveryDetails.js:50`).
- **No secondary Add:** L125 renders recommendations 2..n without a button. Fix: add a compact Add button.
- **Volatile history:** L16 `const chats = new Map()` is a module-scoped Map, lost on reload. Phase 08 (shared chat state, per-user history) replaces it. Do not touch before Phase 08.
- **Live region:** L111 puts `aria-live="polite"` on the whole log, which re-reads everything on each turn. Use `role="log"`, or announce only the last assistant message.

### FM-015 Settings and support copy (Batch C, after Phase 08)
- `workspaces.js:558` `'/account/settings': AccountPage` is the same screen as `/account`. `AccountNav` lists "Settings" at L370. FEATURE_PARITY row `SETTINGS` says to implement it.
- **Fix:** add `SettingsPage` (name, email read-only, password change or reset link per Phase 02 auth, notification and sound toggles, default payment copy "Cash on Delivery", log out). Decide with Phase 08 what persists (Firestore profile preferences). Until the data exists, the minimum is to remove the nav item or redirect `/account/settings` to `/account`.
- `workspaces.js:402` "Start Live Support Chat" links to `/help` (static FAQ). **Fix:** relabel "Open Help & Support". Pure copy, safe now, but it sits in `workspaces.js`, so Batch C.

### FM-016 Reviews filters and plural (Batches B, C)
- `workspaces.js:490` `{summary.count} … reviews` and L493 `{summary.count} reviews`. `DataTable.js:89` `{rows.length} records`.
- **Fix:** shared `plural(n, 'review')` in the shared formatter (Phase 01 `@foodmind/core` formatting, or a local helper until then). Replace the 3 sites.
- **Nested sidebars:** `AccountLayout` (`workspaces.js:377`) wraps `FilterPanel` plus `DataTable` inside another `.fw-filter-layout` (L496). Fix: `FilterPanel` accepts `inline` (a horizontal bar, collapsed `<details>` at ≤700). Use it inside `AccountLayout` and `WorkspaceLayout`. DataTable and FilterPanel belong to Batch B, the call sites to Batch C.

### FM-017 Order IDs, rider pin, review CTA (Phases 07 and 08, Batch C)
- Order IDs are rendered raw in `workspaces.js:218,221,232,250`, `:467`, and `DiscoveryDetails`. Mobile screens slice `-6`. **Fix:** one shared `formatOrderId` (core). Replace the literals `#{order.id}`.
- Rider pin and "Edit Review" CTA live in mobile screens and `DeliveryMap` (`TrackOrderScreen`, `OrderDetailsScreen`, `RateOrderScreen`). They become fixable on web only once Batch C replaces those mobile screens with web components. Rider-pin logic depends on the Phase 07 map and assignment data.

### FM-018 Rider desktop flow (Batch E, after Phase 07)
- Seven routes (`routes.js:70-76`): active, pickup, confirm-pickup, drop-off, progress, proof, completed. Plus `workspaces.js:541-547` and `RiderWorkspace.js:86-99` (`DeliverySummary` with a static 4-step list).
- Hardcoded strings in the mobile screens, to remove or replace with order data: "3.2 km · 9 min drive", "Arrive in about 13 minutes", "Leave at the door…", "Customer pickup experience", "Back to Delivery". Also `DeliverySummary` `eta` literals at `RiderWorkspace.js:93` ("Heading to customer" / "Heading to pickup"). ETA must come from the Phase 07 route ETA.
- **Fix:** one `RiderDeliveryWorkspace` that shows map, pickup and drop-off, pickup code and status actions together. A 4-stage stepper (Pickup, Confirm pickup, Drop-off, Complete) is driven by delivery status, not by the URL.
- **Parity (FEATURE_PARITY rows 46-52):** keep all 7 URLs. Each resolves to the same component with the corresponding stage focused and a `replace` redirect where useful. Do not delete the mobile screens.
- `ProofPage` (`workspaces.js:502-523`) must also say "Arrived at customer" and keep the "Photos stay in this browser" copy only while true (Phase 04 or 07 storage decision).

### FM-019 Duplicate logout, onboarding contradictions, buried availability (Batches B, D, E)
- Duplicate logout sites listed in section 1. Keep exactly one path: the header Account dialog (`Shell.js:98`), rewritten to call `confirmLogout`. Remove `workspaces.js:539` (partner settings-nav button), `workspaces.js:396` (AccountPage) and `RiderWorkspace.js:83` (`RiderAccount`).
- The mobile Store and RiderProfile footers (RN screens) add their own Log Out. These belong to mobile files, so Batch D and E replace them with web components (or the web `ScreenFrame` drops `footer` for those pages) rather than editing `apps/mobile`.
- **Contradictory status timeline:** `PartnerUnderReviewScreen` and `RiderUnderReviewScreen` are mobile files. They show "Approved" with pending steps (Phase 04 server-derived approval). Build web status pages after Phase 04.
- **Buried availability:** `workspaces.js:294` renders `<OrdersPage partner overview />` then `<StoreAvailability />` last. Fix: render `<StoreAvailability />` first, in a prominent status bar. Also add `role="switch"` and a visible state label on the checkbox at L280.
- Rider availability is already prominent (`RiderWorkspace.js:52`).

### FM-020 Menu reorder vs sort/filter, repeated Save (Batch D with Batch B dependency, after Phase 04)
- Order is `useSaved('menu-order:…')` (`workspaces.js:315`). `DataTable` owns its sort internally (`DataTable.js:66`), and the filters live in the URL, so ↑/↓ at L349-350 and drag at L347-348 act on the unfiltered global order and look broken when sorted.
- **Fix:**
  1. Add `onSortChange` (or a controlled `sort`) prop to `DataTable.js:65` (Batch B).
  2. `MenuPage` disables drag and ↑/↓ and shows a hint ("Clear sorting and filters to reorder") whenever a non-Order sort or any filter is active.
  3. Replace per-row Save (`PriceEditor` `workspaces.js:298-306`) with save-on-blur/Enter and an inline "Saved" indicator.
- The persistent order moves server-side in Phase 04 (`FIREBASE.md` menu ordering), so build step 3 against the Phase 04 mutation API. Undo/redo (L316-334) must be re-thought for server writes.

### FM-021 Mobile filters, drawer edge, shortcut clutter (Batch A CSS, Batch B JS, Now for CSS)
- **Drawer:** `desktop.css:122` `.fw-drawer{margin:0 0 0 auto}` opens from the right although the trigger is top-left (`Shell.js:76`). **Fix:** `margin:0 auto 0 0`, plus a left slide only if motion is allowed. CSS only.
- **Palette trigger:** `Shell.js:81` "⌘ K" is always visible. **Fix:** `@media (max-width:700px),(pointer:coarse){.fw-palette-trigger{display:none}}`. Add a `fw-palette-trigger` class in `Shell.js` (Batch B). The Ctrl/⌘+K shortcut still works on keyboards, and the drawer nav lists every destination.
- **Filter fold:** `FilterPanel` (`DataTable.js:30-63`) is always expanded, so at 390×844 it fills the viewport. **Fix:** wrap the body in `<details open>` on desktop and closed on narrow screens, as the pipeline view already does at `workspaces.js:246` (`fw-queue-filters`). A small `useMediaQuery('(max-width:700px)')` hook can set the initial `open`. Show "Filters (N active)" like L246. Batch B.
- **Coarse-pointer sizing:** see FM-024.

### FM-022 Delivery reload loading state (Phases 02 and 06 data. Batch E presentation)
- `workspaces.js:541-547`: when `rider.activeDelivery` is null on a deep link, `RiderActiveDeliveryScreen` renders "No active delivery". `ResourcePage` (`Desktop.js:63-81`) only loads `orderId`.
- **Presentation fix:** while the rider data is not yet synced, render `<div className="fw-skeleton" role="status">Loading delivery…</div>`. This needs a "synced" flag from the data layer (Phase 06). Storage races are a data concern and out of scope for the UI batches.

### FM-023 Public pages (Batch B for JS, Batch A for CSS, Now)
- `PublicPages.js:21` renders "STEP 01-03" kickers on role cards (`fw-how-card`). **Fix:** use role labels ("FOR DINERS", "FOR RESTAURANTS", "FOR RIDERS").
- **Pills:** static `.fw-hero-pills .fw-pill` (L18) look like buttons. **Fix:** introduce `.fw-tag` (no border, muted background, no hover) for non-interactive pills.
- **Tabs and links:** `.fw-auth-tabs a` and header links show default underlines (`desktop.css:21,203`). **Fix:** `text-decoration:none` for `.fw-auth-tabs a` and `.fw-public-header a`, `padding:8px 14px` for header `.fw-button`.
- `/become-a-rider` (`PublicPages.js:56`) is a card whose single action leads to `/sign-up/rider`. **Fix:** replace with rider requirements and benefits plus the single CTA. Keep the URL (parity).
- Hero image upscaled 1.57× (`PublicPages.js:19`, 388×250 source). **Fix:** use a larger fixture image or constrain `height` to the natural aspect ratio.
- Label association: `PublicPages.js:64` uses `<label htmlFor>` pointing at a separate input, while the other fields wrap. Fine, but `fw-root label{display:grid}` (L37) makes the first label (no wrapping) misalign. Use the wrapping pattern like the other fields.
- Landing: `<a href="#how-it-works">` (L15) is a hash link, not `Link`. Fine.

### FM-024 Motion, touch, assets, 404 (Batches A, B, C, D)
- **Reduced motion:** the web CSS has no animation. Add a defensive block `@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}` (Batch A). Native-only: `react-native-reanimated` `FadeIn` in `HomeScreen.js:93`, `DishDetailScreen.js:63`, `AIScreen.js:143,180`, `RestaurantScreen.js:43`, and `Animated` in `SplashScreen.js`. These are mobile files and not rendered by web (web overrides Home, Dish, AI, Restaurant and Splash). Gate with `useReducedMotion()` only in a native-owned task.
- **Touch targets:**
  - `desktop.css:23-26` sets `min-height:32px` on all controls, and L274, L276 set 28px for stepper and × buttons. **Fix:** `@media (pointer:coarse){.fw-root :is(button,input,select,textarea,.fw-button,.fw-nav a){min-height:44px}.fw-stepper button,.fw-icon-button{min-height:44px;min-width:44px}}`. Check the checkbox rule at L29 (`min-height:0`) stays.
  - Header "Menu" trigger and the `×` Modal close (`browser.js:52`) need the same.
- **Dish photos:** Margherita Pizza, Chicken Biryani and Chicken Karahi have no photo, and Chicken_Wrap is grayscale (`apps/mobile/src/data/foodPhotos.js` and assets, mobile-owned). Not a CSS fix. Use `FoodThumbnail` fallback (already used) or add fixture images. Defer to the asset owner.
- **Search placeholder:** `Shell.js:79` is always "Search FoodMind". **Fix:** role-based ("Search dishes", "Search orders", "Search deliveries") via the existing `searchPath` map at L52. Batch B.
- **File inputs and fieldset:** `Onboarding.js:33` renders a raw `<input type=file>`. `Onboarding.js:72` has an unstyled `<fieldset>`. **Fix:** CSS for `.fw-drop input[type=file]` using `::file-selector-button`, and `.fw-root fieldset{border:1px solid var(--fm-border);border-radius:var(--fm-radius-md)}` (Batch A).
- **404 recovery:** `Desktop.js:34` `Recovery` always shows "Try again" (a page reload). `Desktop.js:135,142` use it for "Page not found". **Fix:** `Recovery` takes `retry={false}` for not-found and shows "Go to Home" and (when signed in) a link to the role home. Keep "Try again" only for the `PageBoundary` error case. Batch B, tiny edit to `Desktop.js` (coordinate with Phase 01 Task 6).
- **Hover affordance on primary:** `desktop.css:32` hover `inset box-shadow primaryMuted` is invisible on `.fw-primary`. Add `.fw-primary:hover{filter:brightness(.92)}`.
- **Focus ring:** `desktop.css:30-31` uses `info` (#3B7DD8) with `!important`. It passes 3:1 on page backgrounds (4.11 white, 3.96 background). It is lost against `.fw-primary` fills when the offset ring is clipped inside overflow containers. Check in the browser; the fix is `outline-offset` and `overflow:visible` on cards.

### TECH-08 Multi-responsibility files and duplicated logic (Step 0, Batches B to E)
- **Split `workspaces.js`** (566 lines) into feature files, a mechanical move with no behavior change: `customer/Browse.js`, `Cart.js`, `Checkout.js`, `Account.js`, `Addresses.js`, `Orders.js` (shared with partner), `partner/Overview.js`, `Menu.js`, `Reviews.js`, `rider/History.js`, `Proof.js`, `WorkspaceLayout.js`, `shared/format.js`.
- **Shared extractions** (new files, nothing deleted until call sites move):
  - `PageHeader.js`, from 10 copies of `fw-page-head`.
  - `usePreviewBase()` replaces 9 `startsWith('/partner/preview')`.
  - `useLogout()` replaces 4 logout implementations.
  - `format.js` (`money`, `date`, `day`, `plural`, `formatOrderId`, ideally in `@foodmind/core`).
  - `EmptyState`, `LoadingState` and `ErrorState`, from about 15 inline strings with inconsistent roles (`role=status` or `alert`, or a bare `<p>`; for example `workspaces.js:508,544`, `MenuEditor.js:19`, `DiscoveryDetails.js:31,63`, `RiderWorkspace.js:70`).
  - `Record` and card components shared by Browse, AI and Rider.
- **Dead or duplicated code:** `workspaces.js:541-545` repeats the same `page.params.deliveryId && !['RiderCompleted','RiderRate'].includes(…)` check twice.
- **CSS:** consolidate the 3 + 4 duplicate media blocks and split `desktop.css` by area (base, shell, components, each page). Batch A owns the split, then feature batches add only their own `styles/<area>.css`.

### TECH-11 Web regression tests and silent render errors (Batches A and B setup, all batches add cases)
- `Desktop.js:37-41` `PageBoundary` swallows errors with no logging. **Fix:** add `componentDidCatch(error, info){ console.error(…) }` (and a dev-only diagnostic). Batch B.
- No web test directory exists (glob found none). Phase 11 owns the suite. Phase 09 should add focused Playwright or equivalent cases only if a runner already exists; otherwise record the browser checklist in section 6 as manual evidence. Do not add a new framework without approval.

## 4. Proposed batches (disjoint file ownership)

Common rules: nobody edits files owned by another batch. Shared helpers are requested from the owner. Each batch updates its own audit rows with evidence from section 6.

### Step 0 (serial gate, after Phase 01 Task 6 and Phases 05-08 stabilise): structural split
One agent, mechanical, no behavior change.
- Split `workspaces.js` as in TECH-08.
- Create `PageHeader.js`, `usePreviewBase`, `useLogout` and `format.js`.
- Move CSS into per-area files with `desktop.css` retained as the base import.

Everything below depends on this, except Batch A.

### Batch A: tokens, ui package, global CSS (SAFE NOW)
Owns: `packages/ui/**`, `apps/web/src/desktop.css` (and later `styles/*.css`).
- FM-003 tokens and AppButton fills (native visual check required).
- FM-005 cascade fix.
- FM-006 interim: remove the L129-130 and L158 flattening.
- FM-012 CSS: remove the hover-hidden Add, auto-fit grids, aligned card footers.
- FM-013 Icon additions (`user`, `bell`, `dashboard`) plus `aria-hidden` default.
- FM-021 drawer left.
- FM-021 coarse-pointer palette hide class.
- FM-023 link and tab underline and tag styles.
- FM-024: reduced-motion guard, 44px coarse-pointer targets, `fieldset` and file-input styles, primary hover.
- `.fw-success-card` rule.
- Why safe: edits only CSS and tokens (additive), no web JS file shared with Phase 01 Task 6 or behavior phases. Risk: Batch A adds class names (`fw-palette-trigger`, `fw-tag`) that B and C use later. Add the rules now and document class names in the file.
- Native: AppButton and token changes must be screenshot-checked on the mobile build before the batch closes.

### Batch B: shell, shared web components, public pages (PARTLY NOW, rest after Step 0)
Owns: `Shell.js`, `browser.js`, `DataTable.js`, `PublicPages.js`, `shared-adapters.js`, `confirm.js`, `ScreenFrame.js`, new `PageHeader.js`, and the `Recovery` and `PageBoundary` blocks of `Desktop.js`.
- FM-006: `ScreenFrame` renders h1.
- FM-013: Shell icons and bell, notifications relabel.
- FM-016: `plural` in DataTable, inline `FilterPanel`.
- FM-019: single logout via `confirmLogout`.
- FM-021: collapsible `FilterPanel`, palette class, header cart badge, drawer.
- FM-023: public copy and rider welcome.
- FM-024: placeholder and 404 recovery.
- TECH-11: `PageBoundary` logging.
- DataTable: `onSortChange` for D.
- Safe now only as new files (`PageHeader.js`, helper hooks). Edits to existing files wait until Phase 01 Task 6 finishes, because that task rewrites their import lines.

### Batch C: customer workspace (AFTER Phase 08)
Owns: customer files from Step 0 (Browse, Cart, Checkout, Account/Settings, Addresses, customer Orders and Reviews), `DiscoveryDetails.js` (Dish, Compare, AI), and new web components replacing OrderDetails, Track, Placed, Rate, Help, EditProfile, Rewards.
- FM-005 duplicate address bar.
- FM-006 headings and dedicated Track and Details layouts.
- FM-012 Add feedback.
- FM-014 (after Phase 08 chat state).
- FM-015 Settings and support copy.
- FM-016 call sites.
- FM-017 order ID and review CTA.
- FM-024 touch items in Cart.
- Checkout: disabled "Schedule" button and card payment tiles should be `disabled` or `aria-disabled` radio items (`workspaces.js:171,174`).

### Batch D: partner workspace (AFTER Phase 04 and 05)
Owns: partner files from Step 0 (Overview, partner Orders pipeline, Menu, MenuEditor, partner Reviews), new web components for PartnerOrderStatus, NewOrder, Preparing, Store, EditStore, PartnerStatus, and `Onboarding.js` (partner mode).
- FM-006 (partner screens).
- FM-019: availability first, remove the in-page Log Out, truthful status timeline.
- FM-020: reorder disabled when sorted or filtered, save-on-blur.
- FM-017 (partner order IDs).
- Depends on Batch B (`DataTable` sort props).

### Batch E: rider workspace (AFTER Phase 07)
Owns: `RiderWorkspace.js`, rider files from Step 0 (History, Proof, WorkspaceLayout rider branch), new `RiderDeliveryWorkspace`, `Onboarding.js` (rider mode, split from D, so assign D and E separate files in Step 0).
- FM-018 consolidated delivery workspace and real ETA and addresses.
- FM-019 (`RiderAccount` logout).
- FM-022 loading state.
- FM-006 (rider screens).
- FEATURE_PARITY rider rows 44-62: map every old URL to the new workspace.
- Earnings weekly chart (FM-010, Phase 08) if not yet shipped.

### Which can start now
| Batch | Start now? | Notes |
|---|---|---|
| A | Yes | CSS and `packages/ui` only. Needs a native visual check. |
| B | New files only | `PageHeader.js` and hooks. Existing-file edits wait for Phase 01 Task 6. |
| Step 0, C, D, E | No | They edit files that Phase 01 Task 6 and Phases 04-08 are changing. |

## 5. Cross-cutting accessibility, state and consistency checklist

| Area | Finding | Where | Fix |
|---|---|---|---|
| Landmarks | Skip link, `<main tabIndex=-1>`, labelled `<nav>`s, header search role are present | `Shell.js:74-93` | Keep. Add `aria-current="page"` on the home breadcrumb link when at home (`Shell.js:90`) |
| Menu trigger | No `aria-expanded` or `aria-controls`, and the label is "Menu" | `Shell.js:76` | Add `aria-haspopup="dialog"` and a visible hamburger icon |
| Nav labels | `aria-label` and `title` duplicate the visible label | `Shell.js:69` | Drop `title`, keep the visible text. Label only when the span is hidden |
| Icon roles | `Icon` has no hidden or label handling | `packages/ui/components/Icon.js:23-26` | Default decorative (`aria-hidden`). Take an optional `accessibilityLabel` and set `role="img"` when present |
| Form errors | `AppInput` error text has no alert role or association | `AppInput.js:39` | Add `accessibilityRole="alert"` and link via `aria-describedby` |
| Switch semantics | Partner availability and menu toggles are plain checkboxes | `workspaces.js:280,344` | Add `role="switch"`, keep the visible state text |
| Payment and schedule tiles | `div` and `button` that look selectable | `workspaces.js:171,174` | Radio group semantics; disabled options use `disabled` |
| Live regions | The entire chat log and several `<p role="status">` placed far from the trigger | `DiscoveryDetails.js:111`, `workspaces.js:103` | `role="log"`, and put status next to the triggering control |
| Progress | Order progress and delivery steps are `div`s | `workspaces.js:233-236` | Use `<ol>` with `aria-current="step"` (as `RiderWorkspace.js:95` already does) |
| Loading, empty and error | Inconsistent (see TECH-08 list) | many | One `LoadingState`, `EmptyState` and `ErrorState`. `role=status` for info, `role=alert` for failures, always with a recovery link |
| Modal | Good: native `<dialog>`, Esc, focus restore. Close button and `×` are 32px | `browser.js:37-54` | Enlarge on coarse pointers |
| Tables | Good: `scope`, `aria-sort`, labelled scroll region. The row checkbox label falls back to `row.id` | `DataTable.js:99-108` | Provide `rowLabel` prop |
| Focus ring | Present, `!important` | `desktop.css:30-31` | Verify against filled buttons and inside overflow containers |
| Shared consistency | 10 copies of page header, 9 of preview base, 4 of logout | see TECH-08 | Step 0 |

## 6. Browser verification checklist (Phase 09 gate)

Run against a local or emulator-backed build. Record screenshots or notes per FM ID in `AUDIT_REGISTER.md`. A source review or dev bundle is not evidence.

**Viewports (6):** 390×844, 768×1024, 1024×768, 1280×800, 1440×900, 1920×1080. For each, check: no document-level horizontal scroll, no horizontal scroll inside the sidebar, header does not wrap badly, the drawer or rail behaves (≤700 drawer on the left, 701-1023 80px rail, ≥1024 full sidebar).

**Roles and routes (minimum per viewport):**
- Public: `/`, `/sign-in`, `/sign-up`, `/sign-up/partner`, `/sign-up/rider`, `/become-a-rider`, an unknown URL (404 without a reload-only "Try again").
- Customer: `/home`, `/search`, `/restaurants/:id`, `/dishes/:id`, `/compare`, `/ai`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/confirmation`, `/orders/:id/track`, `/orders/:id/review`, `/help`, `/account`, `/account/settings`, `/account/addresses`, `/account/reviews`, `/account/rewards`.
- Partner: `/partner` (availability first, no duplicate table), `/partner/orders` (pipeline and `?view=table`), `/partner/orders/:id`, `/partner/menu`, `/partner/menu/new`, `/partner/menu/:id/edit`, `/partner/reviews`, `/partner/store`, `/partner/store/edit`, `/partner/store/documents`, `/partner/onboarding`, `/partner/onboarding/status`, `/partner/preview/home` (no mutations).
- Rider: `/rider/jobs`, `/rider/offers/:id`, every `/rider/deliveries/:id/*` URL (each resolves to a reachable state), `/rider/earnings`, `/rider/history`, `/rider/profile` and sub-pages, `/rider/onboarding` and sub-pages, `/rider/support`.

**Per page:**
- Exactly one `<h1>` (DevTools or `document.querySelectorAll('h1').length`).
- Heading order has no skips.
- Loading, empty and error states are reachable and have a recovery link.
- No unlabeled icon buttons.

**Keyboard path (no mouse):**
1. Tab to "Skip to content" and activate it. Focus lands in `<main>`.
2. Tab through the header (Menu, search, palette, notifications, account) and sidebar. Visible focus ring on every stop, including on filled buttons.
3. Ctrl/⌘+K opens the palette. Arrow keys and Enter run a command. Esc closes and focus returns to the opener.
4. Open each dialog (account, notifications, shortcuts, address-delete confirm, cart remove). Focus is trapped inside, Esc closes, focus returns.
5. Customer: add a dish (with and without a mouse, confirm Add is visible without hover and announced), change quantity, checkout, place an order.
6. Partner: reorder menu items with ↑/↓ unsorted, and confirm reorder is disabled when sorted or filtered. Toggle availability with Space.
7. Rider: go online, accept an offer, advance the delivery stages with the keyboard.
8. DataTable: sort a column, select a row, open row actions, export CSV.

**Contrast and motion:**
- Re-measure each pair in section 2 in the browser (DevTools contrast panel or axe).
- Emulate `prefers-reduced-motion: reduce`, and emulate a coarse pointer to confirm 44px targets.
- 200% zoom and 320px width: no clipped content.

**Native regression:** open the shared `packages/ui` components in the mobile app (buttons, inputs, icons, cards) after any `packages/ui` change.

## 7. `@foodmind/mobile` imports in the web app (Phase 01 Task 6 input)

Counts are lines containing `@foodmind/mobile` or `../mobile`, from `scripts/check-web-core-boundary.cjs`'s rule (`@foodmind/mobile/src/`) plus config. Total in `apps/web/src`: 102.

| File | Count | What it imports (summary) |
|---|---|---|
| `routes.js` | 33 | `navigation/routes` constants, 30 RN screens (auth, customer, restaurant, rider) |
| `workspaces.js` | 24 | catalog and `data/*` helpers, redux slices and thunks, hooks, `services/api`, `RiderWorkScreens` screen, photo data |
| `Desktop.js` | 12 | `AppStorage`, `store`, session thunks, `apiThunks`, `services/api`, `apiOrderMap`, `ordersSlice`, routes, `useRider`, `usePartner`, `useRiderRealtime`, `PreviewContext` |
| `DiscoveryDetails.js` | 8 | catalog, `foodPhotos`, menu and cart slices, `customerSlice`, `userKey`, `data/aiChat`, `services/aiRecommendations` |
| `RiderWorkspace.js` | 8 | `useRider`, `useRiderRealtime`, `apiThunks`, `data/riderRequests`, catalog, `session`, `DeliveryMap` component, `services/api` |
| `Shell.js` | 6 | `session`, cart, orders, rider, partner and addresses slices |
| `Onboarding.js` | 5 | `usePartner`, `useRider`, `data/partnerOrders`, partner and rider slices |
| `PublicPages.js` | 3 | catalog, `restaurantPhotos`, `navigation/routes` |
| `MenuEditor.js` | 2 | `FoodThumbnail`, `menuSlice` |
| `shared-adapters.js` | 1 | relative `../../mobile/src/components/ScreenFrame.js` (not matched by the boundary script's pattern; handle explicitly) |

Non-`src` references that also need rewiring or an explicit exemption: `apps/web/index.js:6` (`@foodmind/mobile/src/App`), `metro.config.js` (`../mobile/configure-metro` and 2 `../mobile/src/...` override paths), `babel.config.js` (`../mobile/babel.config`) and `package.json` (`"@foodmind/mobile": "*"`).

Notes for Task 6:
- About 70 of the 102 lines are pure logic, redux or service imports that can move to `@foodmind/core`. About 38 are React Native presentation: 30 screens in `routes.js`, `FoodThumbnail`, `DeliveryMap` and `RiderRequestDetailsScreen`. Those either stay as adapters behind a mobile-owned barrel or get replaced by web components in Phase 09 Batches C-E.
- The web-owned replacements for those 38 imports are exactly the Phase 09 deliverables, so Phase 09 Batches C-E reduce Task 6's residual adapter list as they land.
- Do not move Phase 09 UI edits ahead of Task 6 in the same files. The overlap is mostly import lines, but concurrent edits to one file are risky.
- `ScreenFrame` and `confirm` overrides in `metro.config.js` exist because `routes.js` reuses the mobile screens. As each screen is replaced, the corresponding override becomes removable.
