# Feature parity inventory - baseline, not test results

Derived from current checkout (`apps/web/src/routes.js`, `apps/mobile/src/navigation/routes.js`) on 2026-12-06. Current web router defines 54 explicit route entries across 54 unique path patterns (includes `/sign-up/:role`, address new/edit paths, `/orders/:orderId/help`, `/help`, `/partner/orders/:orderId/pickup`, `/partner/menu/new`, `/partner/store/documents`). Mobile defines 65 route constants including container/tab aliases. The table below remains the 58 logical-capability baseline used by the migration plan (No Match and partner preview counted separately); route-count differences are tracked here, not treated as proof of missing/extra product behavior. No row is runtime-verified for Firebase migration.

| Role | Mobile route constant | Web path(s) | Known check | Migration verification |
|---|---|---|---|---|
| Auth | `SPLASH` | `/` | Preserve actions and guards; verify both platforms | Pending |
| Auth | `LOGIN` | `/sign-in` | Preserve actions and guards; verify both platforms | Pending |
| Auth | `REGISTER` | `/sign-up`<br>`/sign-up/:role` | Preserve actions and guards; verify both platforms | Pending |
| Auth | `RIDER_WELCOME` | `/become-a-rider` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `HOME_ROOT` | `/home` | FM-005/FM-012: responsive grid and sidebar | Pending |
| Customer | `SEARCH_ROOT` | `/search` | FM-012: visible add action; no-match state | Pending |
| Customer | `RESTAURANT_DETAIL` | `/restaurants/:restaurantId` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `DISH_DETAIL` | `/dishes/:dishId` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `COMPARE_DISHES` | `/compare` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `AI` | `/ai` | FM-014: feedback, secondary recommendations, history | Pending |
| Customer | `CART_ROOT` | `/cart` | FM-002: note persistence | Pending |
| Customer | `CHECKOUT` | `/checkout` | FM-002/FM-004: note, server quote, COD | Pending |
| Customer | `ORDERS` | `/orders` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `ORDER_DETAILS` | `/orders/:orderId` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `ORDER_PLACED` | `/orders/:orderId/confirmation` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `TRACK_ORDER` | `/orders/:orderId/track` | FM-006/FM-017: heading, map state | Pending |
| Customer | `RATE_ORDER` | `/orders/:orderId/review` | FM-009: await review save | Pending |
| Customer | `HELP_SUPPORT` | `/orders/:orderId/help`<br>`/help` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `PROFILE_ROOT` | `/account` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `SETTINGS` | `/account/settings` | FM-015: real settings needed; currently duplicate account | Pending |
| Customer | `EDIT_PROFILE` | `/account/profile` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `ADDRESSES` | `/account/addresses`<br>`/account/addresses/new`<br>`/account/addresses/:addressId/edit` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `MY_REVIEWS` | `/account/reviews` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `REWARDS` | `/account/rewards` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `DASHBOARD` | `/partner` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_ORDERS_LIST` | `/partner/orders` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_ORDER_STATUS` | `/partner/orders/:orderId`<br>`/partner/orders/:orderId/pickup` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_NEW_ORDER` | `/partner/orders/:orderId/new` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_PREPARING_ORDER` | `/partner/orders/:orderId/preparing` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `MANAGE_MENU` | `/partner/menu` | FM-004/FM-020: CRUD and ordering | Pending |
| Partner | `EDIT_MENU_ITEM` | `/partner/menu/new`<br>`/partner/menu/:itemId/edit` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_REVIEWS` | `/partner/reviews` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_STORE` | `/partner/store` | FM-004/FM-019: persistence and duplicate logout | Pending |
| Partner | `PARTNER_EDIT_STORE` | `/partner/store/edit` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_REGISTER` | `/partner/onboarding` | FM-008/FM-019: persisted simplified onboarding | Pending |
| Partner | `PARTNER_DOCUMENTS` | `/partner/store/documents` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_UNDER_REVIEW` | `/partner/onboarding/status` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_JOBS` | `/rider/jobs` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_REQUEST_DETAILS` | `/rider/offers/:requestId` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_ACTIVE_DELIVERY` | `/rider/deliveries/:deliveryId` | FM-018/FM-022: preserve all delivery capabilities; loading on deep link | Pending |
| Rider | `RIDER_TO_PICKUP` | `/rider/deliveries/:deliveryId/pickup` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_CONFIRM_PICKUP` | `/rider/deliveries/:deliveryId/confirm-pickup` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_TO_CUSTOMER` | `/rider/deliveries/:deliveryId/drop-off` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_UPDATE_STATUS` | `/rider/deliveries/:deliveryId/progress` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_PROOF` | `/rider/deliveries/:deliveryId/proof` | FM-018: proof fixture / correct status | Pending |
| Rider | `RIDER_COMPLETED` | `/rider/deliveries/:deliveryId/completed` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_RATE` | `/rider/deliveries/:deliveryId/rate` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_EARNINGS` | `/rider/earnings` | FM-010: restore weekly chart and reconcile KPI | Pending |
| Rider | `RIDER_HISTORY` | `/rider/history` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_PROFILE` | `/rider/profile` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_EDIT_PROFILE` | `/rider/profile/edit` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_DOCUMENTS_VEHICLE` | `/rider/profile/documents` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_REGISTER` | `/rider/onboarding` | FM-008/FM-019: persisted simplified onboarding | Pending |
| Rider | `RIDER_DOCUMENTS` | `/rider/onboarding/documents` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_UNDER_REVIEW` | `/rider/onboarding/status` | Preserve actions and guards; verify both platforms | Pending |
| Rider | `RIDER_SUPPORT` | `/rider/support` | Preserve actions and guards; verify both platforms | Pending |
| Customer | `NO_MATCH` | `/search (alias / empty state)` | Preserve actions and guards; verify both platforms | Pending |
| Partner | `PARTNER_CUSTOMER_PREVIEW` | `/partner/preview/home (prefix supports customer routes)` | Preserve actions and guards; verify both platforms | Pending |

## Feature acceptance notes
Record mobile and web actions, authorization, persistent data source, loading/error behavior, deep-link result and actual evidence per row as implementation advances. If a desktop workspace combines steps, map all previous capabilities and URLs to reachable states instead of deleting them. Native layouts are not required to match desktop. Account settings should be implemented rather than silently aliased; weekly rider earnings chart must be restored. No Match may remain integrated into search. Partner preview must not mutate live customer or partner data. Keep old redirects where useful. Confirm unused screens are unreachable and not imported before deletion.

### Repair evidence (2026-12-06)
The existing screen inventory and routes were preserved. This repair connected functional behavior to shared Firestore and REST services, not visual redesign. Order lists/tracking, partner menu/store, rider offers/history, reward reads and simulated map location have source-level integration changes on both platforms. No new feature-parity row is runtime-verified: browser and native walks still need to be performed using DEMO_SETUP.md. Actual uploads, native GPS, multi-restaurant browsing, vouchers/support and other previously incomplete capabilities remain open.
