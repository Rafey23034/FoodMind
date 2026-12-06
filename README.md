# FoodMind

A university software engineering course project: a food delivery app with customer, restaurant partner and rider portals on Expo/React Native and desktop web. The current backend uses Express, Firebase Authentication and Cloud Firestore. Redux Toolkit holds client-side state; shared services and domain logic live in `packages/core`.

## Start here

Follow [Local Firebase demonstration](docs/implementation/DEMO_SETUP.md) for installation, emulator startup, local seed data, web/Android commands, demo accounts, Mapbox/Gemini configuration and verification. It does **not** require cloud deployment or paid billing.

## Repository layout

- `apps/mobile`: Expo mobile screens, navigation and platform adapters.
- `apps/web`: desktop browser routes, layouts and reused mobile presentation adapters.
- `apps/api`: Express REST API, Firebase Admin repositories and business rules.
- `packages/core`: shared contracts, Redux, API client, location/realtime services.
- `packages/ui`: shared brand and UI primitives.
- `firebase`: local seed/test scripts; rules and indexes are at the repository root.
- `database`: legacy SQL artifacts retained until cleanup is verified; not needed for the Firebase demo.
- `docs/implementation`: architecture, audits, progress and phase plans.

## Project status

See [repair report](docs/implementation/REPAIR_REPORT.md), [handoff](docs/implementation/HANDOFF_REMAINING.md) and [progress](docs/implementation/PROGRESS.md). Firebase-backed client/server integration is being completed; do not mistake local sample controls for live services. Native GPS, cloud deployment, actual uploads, full multi-restaurant storefront coverage, vouchers/support and full runtime regression tests remain incomplete or unverified. Payment is cash on delivery.

## Android notes

Start an Android Studio emulator. Run `npm run android` from the repository root with the frontend emulator environment in the demo guide. On Windows `npm run android` prepares the project-local Ninja helper; if `apps/mobile/tmp/` has been cleared, run `npm run android:setup` before opening the generated Android project directly in Android Studio. The project uses Expo SDK 58, React Native 0.88 and React 19.3. Use Java 21 for Firebase emulators; keep the Android toolchain configured as required by Android Studio.

## Testing

Run `npm run check`, `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false`, `npm run test:api`, `npm run test:emulator` and `npm run web:build`. For fast dependency-free checks, run `node --test packages/core/tests/*.test.js apps/api/test/rider-serialize.test.js` and `node scripts/check-web-core-boundary.cjs`.

Do not run the legacy destructive `api:test-db` command. Do not deploy or seed live Firebase from the local demo instructions.
