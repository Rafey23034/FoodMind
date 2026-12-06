# Firebase and external services setup

## Existing project (user supplied, not independently connected)
Project: `foodmind-d01fc`. Firebase MCP and Superpowers are already installed in the user's OpenCode environment. Verify read-only project metadata first. The following is public Firebase client configuration, not Admin credentials:

```js
const firebaseConfig = {
  apiKey: "<web API key: copy it from the Firebase console, Project settings>",
  authDomain: "foodmind-d01fc.firebaseapp.com",
  projectId: "foodmind-d01fc",
  storageBucket: "foodmind-d01fc.firebasestorage.app",
  messagingSenderId: "347353228551",
  appId: "1:347353228551:web:20dcec2e48d64752af51a2"
};
```

Use compatible npm SDK versions (inspect Expo/package lock first); no CDN imports. Central shared initialization with app singleton; web persistence and React Native AsyncStorage Auth persistence as supported by installed SDK. Keep the public config in explicit env or shared config, never put Admin credentials or Gemini secrets in it. Expo public env values must be static references; provide both app env examples as required. Firebase Admin uses local Application Default Credentials or approved service-account file path outside git; never copy a private JSON into this pack. Emulator hosts must be explicit, with correct platform reachability (browser localhost, Android emulator host alias or developer LAN where appropriate). Do not assume MCP login supplies runtime Admin credentials.

## Preflight
Check active project ID, registered app, Auth email/password provider, Firestore enabled/location, existing rules/indexes/collections, billing and storage availability. Record evidence or blocked status. Do not turn on billing, change auth providers, deploy rules, overwrite cloud docs or seed cloud accounts without explicit permission. Develop and test rules/indexes using emulator; use fake data. Cloud deployment requires user approval.

## Proposed Firestore collections (refine with actual contracts)
| Path | Key fields / intent |
|---|---|
| users/{uid} | name, role, status, phone; authoritative role/approval set by backend |
| users/{uid}/addresses/{id} | label, address, manually selected lat/lng |
| users/{uid}/favourites/{id} | restaurantId, menuItemId |
| users/{uid}/settings/preferences | nonprivileged preferences |
| restaurants/{id} | ownerId, name, description, location, availability |
| restaurants/{id}/menuItems/{id} | name, category, price, options with stable IDs, available, imageRef, sortOrder |
| orders/{id} | customerId, restaurantId, partnerId if needed for rules, riderId, immutable item/address snapshots, totals, status, note, timestamps, assignment |
| checkoutAttempts/{id} | uid, request fingerprint, orderId; deterministic per attempt, backend-only |
| deliveryOffers/{id} | orderId, riderId, status, expiresAt, minimal eligible offer info |
| deliveryLocations/{orderId} | riderId, customerId, partnerId, lat/lng, updatedAt, simulated |
| reviews/{id} | orderId, customerId, restaurantId, rating, comment, timestamps |
| applications/{uid} | role, submitted fields, fixture refs, status |
| rewardLedger/{id} | userId, orderId or redemptionId, points delta; backend-only writes |
| vouchers/{id} | ownerId, value, redeemedAt/orderId |
| supportTickets/{id} | userId, orderId if applicable, message, status |
| carts/{uid} | the customer's saved cart: restaurantId, items, note, updatedAt; written only through the API (`/api/v1/cart`), no client rules |

Avoid exposing private order/contact/PIN data to unassigned riders; separate offer summaries and verification secrets if necessary. Firestore rules are not query filters. Include participant IDs needed for scoped queries and rule checks. Deny by default; explicitly allow public menu reads and participant/owner-scoped reads. All privileged writes server-only. If direct location writes are chosen, require authenticated assigned rider, active delivery, valid fields and bounded coordinates; otherwise use Express. Test cross-role denied operations and logout. Keep one timestamp strategy, preferably server timestamps; indexes checked into repo. Seed script idempotent and emulator-first, never destructive by default.

## Course constraints and external tokens
- Cash on delivery. No actual identity documents or customer data needed. Use fictional fixtures for onboarding/proof or Storage emulator. Actual Cloud Storage may require billing; check the project and get permission before enabling.
- Mapbox: eligible account holder can obtain a public `pk.` token through https://console.mapbox.com/ or https://account.mapbox.com/access-tokens/. Existing API variable `MAPBOX_ACCESS_TOKEN`; use scoped token, keep server token out of frontend if used only by backend. If web map rendering needs a public token, use a separately scoped client token. Verify current pricing, plan/terms and token scopes. Do not store temporary geocoding results as permanent addresses; use manually selected coordinates or fixture addresses unless licensed for storage.
- Existing `GEMINI_API_KEY`, `GEMINI_MODEL`, `MAPBOX_LANGUAGE`, `MAPBOX_COUNTRY`, `DEFAULT_GEO_LAT`, `DEFAULT_GEO_LNG` are in apps/api/.env.example. Keep sensitive keys in ignored server environment. Mapbox/Gemini connectivity unverified. AI fallback may be deterministic and clearly labelled, not a fake live response.
- Existing API origin env `EXPO_PUBLIC_API_URL`; keep device-appropriate host configuration. Never include real secrets in tests, reports or source control.

Official references: https://firebase.google.com/docs/web/setup ; https://firebase.google.com/docs/auth ; https://firebase.google.com/docs/firestore/query-data/listen ; https://firebase.google.com/docs/rules ; https://firebase.google.com/docs/emulator-suite ; https://docs.mapbox.com/help/getting-started/access-tokens/ . Verify SDK compatibility and current service conditions when implementing.
