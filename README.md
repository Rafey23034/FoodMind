# FoodMind

A university software engineering course project: a food delivery app with customer, restaurant partner and rider portals on Expo/React Native and desktop web. The current backend uses Express, Firebase Authentication and Cloud Firestore. Redux Toolkit holds client-side state; shared services and domain logic live in `packages/core`.

## Start here

Follow [Local Firebase demonstration](docs/implementation/DEMO_SETUP.md) for installation, emulator startup, local seed data, web/Android commands, demo accounts, Mapbox/Gemini configuration and verification. It does **not** require cloud deployment or paid billing.

Which `.env` file goes where, which values are public or secret, and what "using the same env" shares (the same Firebase cloud, but not the API or the service-account key): [Environment guide](docs/implementation/ENVIRONMENT.md).

## Repository layout

- `apps/mobile`: the Expo app shell: navigation and the screens only the phone uses.
- `apps/web`: the desktop browser app (Material UI).
- `apps/api`: Express REST API, Firebase Admin repositories and business rules.
- `packages/core`: shared contracts, Redux, API client, location/realtime services.
- `packages/ui`: everything both apps share: brand/UI primitives, the screens and components both use, hooks, the Firebase client, Firestore listeners and storage (`src/`), and the shared Metro/Babel setup (`metro/`). The apps depend on `packages/core` and `packages/ui`, never on each other (`node scripts/check-web-core-boundary.cjs` enforces it).
- `firebase`: local seed/test scripts; rules and indexes are at the repository root.
- `database`: ERD images of the retired MySQL design (reference only).
- `docs/implementation`: architecture, audits, progress and phase plans.

## Project status

See [repair report](docs/implementation/REPAIR_REPORT.md), [handoff](docs/implementation/HANDOFF_REMAINING.md) and [progress](docs/implementation/PROGRESS.md). Firebase-backed client/server integration is being completed; do not mistake local sample controls for live services. Not done or not verified: running the apps on a real Android/iOS device, deploying the API (it runs on your own machine), live Gemini replies (the key needs a Google project with API access), and using the upload endpoint from the app screens (the API side exists). Payment is cash on delivery.

## Android notes

Start an Android Studio emulator. Run `npm run android` from the repository root with the frontend emulator environment in the demo guide. On Windows `npm run android` prepares the project-local Ninja helper; if `apps/mobile/tmp/` has been cleared, run `npm run android:setup` before opening the generated Android project directly in Android Studio. The project uses Expo SDK 58, React Native 0.88 and React 19.3. Use Java 21 for Firebase emulators; keep the Android toolchain configured as required by Android Studio.

## Testing

Run `npm run check`, `npm test --workspace @foodmind/mobile -- --runInBand --watchAll=false`, `npm run test:api`, `npm run test:emulator` and `npm run web:build`. For fast dependency-free checks, run `node --test packages/core/tests/*.test.js apps/api/test/rider-serialize.test.js` and `node scripts/check-web-core-boundary.cjs`.

Do not run the legacy destructive `api:test-db` command. Do not deploy or seed live Firebase from the local demo instructions.
