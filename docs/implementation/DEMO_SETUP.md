# FoodMind: Firebase demonstration (cloud and emulators)

## Cloud demonstration on `foodmind-d01fc` (normal usage)

Verified on 2026-12-06 (see PROGRESS.md for the evidence). Only fictional data is used; billing stays off.

1. **API credentials (never committed):** `apps/api/.env` (git-ignored) needs `FIREBASE_PROJECT_ID=foodmind-d01fc`, `GOOGLE_APPLICATION_CREDENTIALS=<path to a service-account JSON kept outside the repo>`, `MAPBOX_ACCESS_TOKEN`, optionally `GEMINI_API_KEY`/`GEMINI_MODEL`, and `CORS_ORIGINS=http://localhost:8082`. Do not set any `*_EMULATOR_HOST` variable.
2. **Frontend config (public identifiers):** `apps/web/.env` and `apps/mobile/.env` (git-ignored) need the `EXPO_PUBLIC_FIREBASE_*` values of the web app (the API key is in the Firebase console, Project settings), `EXPO_PUBLIC_API_URL` (web: `http://localhost:3001`; Android emulator: `http://10.0.2.2:3001`; phone: your LAN IP) and the public `EXPO_PUBLIC_MAPBOX_TOKEN`. Optional: `EXPO_PUBLIC_RIDER_LOCATION=gps` makes an online rider report the real foreground GPS position (browser or device, permission asked); anything else uses the labelled fictional simulation.
3. **Demo accounts and data (one time, approval given for this project):**

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = '<path to key>'
$env:FOODMIND_ALLOW_CLOUD_SEED = '1'
$env:FOODMIND_DEMO_PASSWORD = '<choose a password, 8+ characters>'
node firebase/seed/seed.js --cloud
```

   The seed creates the four Auth users below with the same UID as their Firestore profile and a `role` custom claim. An existing Auth user keeps its password, an email owned by another account is skipped, and existing documents are never overwritten or deleted.
4. Start `npm run api` and `npm run web` (or serve the `npm run web:build` output on port 8082). Use separate browser profiles for different roles: Firebase Auth shares its session across tabs.

The rest of this file describes the **emulator** setup, which is what the automated tests use.


Use the existing `foodmind-d01fc` configuration with **both local emulators**. These commands do not deploy or seed the cloud. The demo accounts are fictional; never put real identity documents into the demo.

## Prerequisites

- Node 26 (the original verified Windows setup used Node 26.13.1 / npm 11.20.0); the current lockfile includes packages requiring Node >=24.12.
- Java 21 for the Firestore emulator; Android Studio/Android SDK if demonstrating the mobile app.
- From the FoodMind root: `npm ci` (internet access is required to install uncached packages).

## Windows PowerShell: four terminals

Terminal 1 — start emulators and keep running:

```powershell
npx firebase emulators:start --only auth,firestore --project foodmind-d01fc
```

Terminal 2 — seed local demo data (safe to repeat) then start the API:

```powershell
$env:FIREBASE_PROJECT_ID = 'foodmind-d01fc'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
node firebase/seed/seed.js
npm run api
```

Terminal 3 — web:

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://localhost:3001'
$env:EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR = '127.0.0.1:9099'
$env:EXPO_PUBLIC_FIRESTORE_EMULATOR = '127.0.0.1:8080'
npm run web
```

Open http://localhost:8082. Use independent browser profiles (not ordinary tabs) for different accounts: Firebase Auth shares its browser session across tabs.

Terminal 4 — Android emulator (optional, Android Studio device must be running):

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:3001'
$env:EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR = '10.0.2.2:9099'
$env:EXPO_PUBLIC_FIRESTORE_EMULATOR = '10.0.2.2:8080'
npm run android
```

For subsequent runs, start Metro with `npm start` in that configured terminal and open the installed app. A physical phone needs a reachable LAN host for all three services; do not expose emulator ports to the public internet. On macOS/Linux, use `export NAME=value` instead of `$env:NAME = 'value'` in each terminal.

## Demo accounts

Emulator: the fixed password `DemoPass123!`. Cloud: the password you passed in `FOODMIND_DEMO_PASSWORD`.

| Role | Email |
|---|---|
| Customer | customer@demo.foodmind.test |
| Partner (Urban Bites) | partner@demo.foodmind.test |
| Second partner | partner2@demo.foodmind.test |
| Rider | rider@demo.foodmind.test |

## Optional integrations

Set `MAPBOX_ACCESS_TOKEN` and `GEMINI_API_KEY` in `apps/api/.env` locally, and `EXPO_PUBLIC_MAPBOX_TOKEN` in each frontend's `.env` (only a public `pk.` token). Restart the API and Expo after changes. Without Mapbox, use the seeded fictional delivery address: map fallback and route-unavailable status are intentional. Gemini failures fall back to deterministic menu suggestions, not a successful live Gemini response. No live cloud credentials are required for the emulator setup. Never commit private credentials, or enable billing automatically. For permanent geocoding, check your Mapbox account entitlement first; use the seeded address rather than storing temporary search results.

## Demo checklist (steps 1-5 and 7 were run against the cloud project on 2026-12-06, see PROGRESS.md)

1. Customer opens the seeded address, adds an available dish, reviews the server quote and enters a delivery note, then places a cash order.
2. Partner sees the new order without refreshing, accepts it, and marks it ready; verify the pickup code is displayed on the restaurant screen.
3. Rider explicitly goes online using demo simulation, receives an offer, accepts before expiry and confirms pickup using the code from the restaurant.
4. Customer/partner track updates, and the customer map should display a rider marker only after assignment; simulated positions must be labelled. Without Mapbox the fallback is expected.
5. Rider marks arrival and completes the order. Check customer status, rider earnings and the customer reward ledger. Submit a customer review.
6. Change a menu item from the partner account, check the customer view. Sign out and sign in as the second partner; verify restaurant-specific data isolation.
7. Stop the API during checkout and confirm no local fake order is created and the cart remains. Restart it and retry. Check the same order isn't duplicated.

## Verification

Run after installation, with the long-running emulators stopped for the `emulators:exec` command:

```powershell
npm run check
node scripts/check-web-core-boundary.cjs
npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false
npm run test:api
npm run test:emulator
npm run web:build
```

The legacy MySQL reset script (`api:test-db`) no longer exists. Results of these commands are recorded in PROGRESS.md.
