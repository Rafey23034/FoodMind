# Environment variables: where they go and what they share

FoodMind reads its settings from three git-ignored `.env` files, one per app. Each has a committed `.env.example` next to it to copy from. Nothing goes in the repository root and no real value is ever committed.

| File | Read by | Copy from |
|---|---|---|
| `apps/api/.env` | the Express API (`npm run api`, loaded by Node's `--env-file`) | `apps/api/.env.example` |
| `apps/web/.env` | the web app, **at build/start time** (`npm run web`, `npm run web:build`) | `apps/web/.env.example` |
| `apps/mobile/.env` | the Expo mobile app, **at bundle time** (`npm start`, `npm run android`) | `apps/mobile/.env.example` |

Restart the API after editing its file, and restart Expo (or rebuild the web export) after editing a web or mobile file: `EXPO_PUBLIC_*` values are copied into the app when it is bundled.

## What each value is

### `apps/web/.env` and `apps/mobile/.env` (same names in both)

| Variable | Public? | Meaning |
|---|---|---|
| `EXPO_PUBLIC_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._APP_ID`, `..._MESSAGING_SENDER_ID`, `..._STORAGE_BUCKET` | Public identifiers | Which Firebase project the app signs in to and listens to (`foodmind-d01fc`). Copy them from the Firebase console, Project settings, your web app. |
| `EXPO_PUBLIC_API_URL` | Public | Where the app finds the Express API. Web: `http://localhost:3001`. Android emulator: `http://10.0.2.2:3001`. A phone: your computer's LAN address. |
| `EXPO_PUBLIC_API_ENABLED` | Public | Set `false` only to switch the API off for the AI helper; sign-in always uses Firebase. |
| `EXPO_PUBLIC_MAPBOX_TOKEN` | Public (`pk.` token only) | Draws the interactive map. Never put a secret (`sk.`) token here. |
| `EXPO_PUBLIC_RIDER_LOCATION` | Public | `gps` = an online rider reports the real foreground GPS position; anything else = labelled fictional simulation. |
| `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR`, `EXPO_PUBLIC_FIRESTORE_EMULATOR` | Public | Only for local emulators; leave unset for the real project. |

Everything starting with `EXPO_PUBLIC_` ends up inside the app that users download or open, so it must never be a secret.

### `apps/api/.env`

| Variable | Secret? | Meaning |
|---|---|---|
| `FIREBASE_PROJECT_ID` | No | The Firebase project the API manages (`foodmind-d01fc`). |
| `GOOGLE_APPLICATION_CREDENTIALS` | **Path to a secret file** | Path to a service-account JSON key kept **outside the repository**. With it the API acts as Firebase admin (it bypasses the security rules). Alternative: `gcloud auth application-default login`. |
| `MAPBOX_ACCESS_TOKEN` | Treat as private | Used by the API for geocoding and routes. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | **Secret** | Used by the API for AI recommendations. The key must belong to a Google project that may use the Gemini API. |
| `CORS_ORIGINS` | No | Browser addresses allowed to call the API (default: localhost 8081, 8082, 19006). Add your web address when you deploy. |
| `PORT` | No | Default 3001. |
| `UPLOAD_DIR`, `UPLOAD_MAX_BYTES`, `UPLOAD_PUBLIC_URL` | No | Image uploads (see `UPLOADS.md`). |
| `OFFER_RADIUS_M`, `OFFER_TIMEOUT_S`, `OFFER_REOFFER_AFTER_S`, `PLATFORM_FEE`, `RIDER_LOCATION_MIN_INTERVAL_MS`, `MAPBOX_*`, `DEFAULT_GEO_*` | No | Tuning values with sensible defaults. |
| `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST` | No | Set **both** to use local emulators instead of the cloud; leave empty for the cloud. |

## If someone uses the same env values as us, do they use the same everything?

Partly. It depends on which values they have:

**The same web/mobile `EXPO_PUBLIC_FIREBASE_*` values: yes, the same Firebase cloud.** Those values point at project `foodmind-d01fc`, so such an app uses the same Authentication user list and the same Firestore data. A user registered by one person can sign in for the other; restaurants, orders, carts, vouchers and tickets are shared. (They are public identifiers, so anyone who has them can also try to register an account; the security rules and the API are what protect the data.)

**The API is not shared.** Each person runs their own API process on their own machine (`localhost:3001`) unless one is deployed. Orders, prices, dispatch, vouchers and support go through the API, so the apps need an API that can reach Firestore.

**Reaching Firestore from the API needs the service-account key, and that is deliberately not in the repository.** Without it the API starts but reports `database: unavailable` and cannot do anything that touches the cloud data. Whoever has the key has full admin power over the project, so share it only through a private channel, or better, add each teammate in the Firebase console (Project settings, Users and permissions) and let them create their own key or use `gcloud auth application-default login`. A teammate who does not want to touch the cloud can use the emulators instead (set the emulator variables in all three files; see `DEMO_SETUP.md`).

**The same Mapbox token or Gemini key means the same account and quota.** Mapbox usage is counted against one account. Gemini is billed to the key's Google project; the current key is rejected by Google until that project has billing (the app falls back to local suggestions).

**What is never shared:** the API process, uploaded images (they are saved on the disk of the machine that runs the API, so an image URL points at that machine), browser local storage and the local simulation.

**Because the cloud project is shared, live data is shared too.** Test with the emulators (`npm run test:emulator`), not against the cloud, and do not delete or edit other people's data. The seeded demo accounts live in the cloud project; their password is passed on privately, it is not in the repository.

## Checklist for a new teammate

1. `npm ci`, then copy each `.env.example` to `.env` in the same folder.
2. Fill `apps/web/.env` and `apps/mobile/.env` with the public Firebase values and your Mapbox `pk.` token.
3. Either get access to the Firebase project and a service-account key (then set `GOOGLE_APPLICATION_CREDENTIALS` in `apps/api/.env`), or use the emulators.
4. Start with `npm run api`, then `npm run web` (or `npm run android` with `EXPO_PUBLIC_API_URL=http://10.0.2.2:3001`).
5. `git status` must never list a `.env` file. Only the `.env.example` files are tracked.
