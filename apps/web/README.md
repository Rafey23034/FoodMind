# FoodMind desktop web

Follow the [local Firebase demo setup](../../docs/implementation/DEMO_SETUP.md) from the repository root. Start the Auth and Firestore emulators, seed demo accounts, start the API and then the web app. Open `http://localhost:8082`. All three roles use the same Firebase-backed API as Android.

## Navigation and shortcuts

- Public pages: `/`, `/sign-in`, `/sign-up`, `/sign-up/partner`, `/sign-up/rider`, `/become-a-rider`.
- Customer: `/home`, `/search`, `/restaurants/:restaurantId`, `/dishes/:dishId`, `/compare`, `/ai`, `/cart`, `/checkout`, `/orders`, `/orders/:orderId`, `/orders/:orderId/track`, `/account/*`, `/help`.
- Partner: `/partner`, `/partner/orders`, `/partner/orders/:orderId`, `/partner/menu`, `/partner/reviews`, `/partner/store/*`, `/partner/onboarding`, `/partner/preview/home`.
- Rider: `/rider/jobs`, `/rider/deliveries/:deliveryId`, `/rider/earnings`, `/rider/history`, `/rider/profile/*`, `/rider/onboarding`, `/rider/support`.

| Shortcut | Action |
| --- | --- |
| Ctrl/⌘+K | Open the command palette while focus is in the app and outside text fields. Browsers may reserve this shortcut; the header button is always available. |
| Up/Down and Enter | Select and run a command while using the palette search. |
| Escape | Close the current dialog or drawer. |
| Tab / Shift+Tab | Move between controls. Browser shortcuts are otherwise left intact. |
| Enter | Submit a focused form, or activate a focused action. |

## Data and browser behavior

- Tables sort and paginate the records currently loaded, not the entire server history. Select all applies to the current filtered view. CSV and Print/Save as PDF use selected rows when available, otherwise all filtered rows. Customer bulk cancellation only sends eligible orders through the existing cancellation flow.
- Filters are stored in URLs. Saved views and menu row order are scoped to the signed-in account in this browser. Menu mutations are wired to the backend; verify persistence and undo/redo semantics locally before demonstrating.
- Onboarding files and delivery proof can be picked or dropped. They stay in browser storage as in the existing preview workflow; no upload or new permissions are required. The app has no camera capture, QR scan, passkey, contact access, or native sharing action. The header notification panel summarizes current updates rather than claiming to be a persistent inbox.
- Keep Mapbox and Gemini tokens on the API server. The three authenticated role portals use the shared Firestore subscription manager. Saved data and local sample records are specific to each browser; sharing a URL does not share the underlying local record.

## Deployment and fallback

Set `EXPO_PUBLIC_API_URL` to the browser-reachable API origin in `apps/web/.env` (or in the build environment). Use an HTTPS API URL when serving the site over HTTPS. `npm run web:build` writes `apps/web/dist/`. Serve assets as files and rewrite app-page requests such as `/orders/42/track` to `index.html` so bookmarks and reloads work. `/api` requests go to your existing API; do not rewrite them to HTML. Firestore uses its own SDK connection.

Set `EXPO_PUBLIC_WEB_DESKTOP_ENABLED=false` and restart the dev server or rebuild to use the previous browser layout. Desktop-specific code stays in `apps/web`; reused role actions and validation remain sourced from the shared mobile application.
