# FoodMind Firebase setup (project `foodmind-d01fc`)

Files at the repo root: `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`. This folder holds the rules tests and fictional seed data. Everything here is emulator-first. Nothing in this folder talks to the cloud unless you explicitly pass `--cloud` to the seed script or run a Firebase CLI deploy yourself.

## Prerequisites
- Node 20+ (checked locally: v26.13.1).
- Java JDK 11+ for the Firestore emulator (checked locally: OpenJDK 17).
- devDependencies (not installed by this change; the coordinator adds them to the root `package.json`):
  - `firebase-tools` (CLI and emulators)
  - `@firebase/rules-unit-testing` (rules tests)
  - `firebase` (client SDK; peer dependency of rules-unit-testing, also used by the apps)
  - `firebase-admin` (needed by `firebase/seed/seed.js` and the API)

## Run the rules tests (emulator, no cloud access)
```powershell
npx firebase emulators:exec --only firestore,auth --project foodmind-d01fc "node --test firebase/tests/firestore.rules.test.js firebase/tests/seed.test.js"
```
Explicit file paths are used because `node --test <directory>` is treated as a glob/file in current Node versions. `firebase/tests/seed.test.js` needs no emulator and can run alone with `node --test firebase/tests/seed.test.js`.

## Start the emulators and seed demo data
```powershell
npx firebase emulators:start --only firestore,auth --project foodmind-d01fc
# in another terminal
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
node firebase/seed/seed.js
```
Ports: Auth 9099, Firestore 8080, Emulator UI 4000. The seed is idempotent and non-destructive: documents are created only if missing, nothing is overwritten or deleted. Demo Auth users and the `role` custom claim are created only when `FIREBASE_AUTH_EMULATOR_HOST` is set. Demo accounts (emulator only, password `DemoPass123!`): `customer@demo.foodmind.test`, `partner@demo.foodmind.test` (Urban Bites), `partner2@demo.foodmind.test` (Spice Route Kitchen), `rider@demo.foodmind.test`. Every seeded document has `isDemo: true`.

Seeding the live project is blocked unless `FOODMIND_ALLOW_CLOUD_SEED=1` and `--cloud` are both given, and `--cloud` also needs `FOODMIND_DEMO_PASSWORD` (8+ characters, never committed) and Admin credentials (`GOOGLE_APPLICATION_CREDENTIALS`). Cloud mode creates the demo Auth users with the profile's UID and a role claim; an existing Auth user is kept as is, an email owned by another account is skipped with a warning, and existing documents are never overwritten. Do that only with explicit approval.

## Deploying rules and indexes (coordinator only, needs approval)
```powershell
npx firebase deploy --only firestore:rules,firestore:indexes --project foodmind-d01fc
```
Run the emulator tests first. Do not deploy before the user approves.

## Design decisions
- **Role source:** the custom claim `request.auth.token.role` (`customer`, `partner`, `rider`), set by the API with `admin.auth().setCustomUserClaims(uid, { role })` after it validates registration or approval. There is no `users/{uid}.role` lookup fallback in the rules: it costs an extra read per rule evaluation and the claim is already server-controlled. Clients must call `getIdToken(true)` after registration or approval so the claim reaches the token. Clients may never write `role` or `status`.
- **Participant IDs:** orders carry `customerId`, `partnerId` (the restaurant owner's uid), `restaurantId` and `riderId` (null until assigned). Rules compare these directly, and list queries must include the matching filter (`where('customerId', '==', uid)` and so on).
- **Writes:** the Express API with the Admin SDK performs all domain mutations (orders, offers, locations, reviews, rewards, vouchers, tickets, restaurants, menus). Clients may only write the narrowly validated documents marked "client" below.
- **Public reads:** only `restaurants` and `menuItems` with `status == 'active'`. Active-menu queries must include `where('status', '==', 'active')`. Aggregated ratings live on the restaurant document, so reviews themselves are private to the author and the restaurant owner.
- **Default deny:** any path not listed in `firestore.rules` is denied.

## Data model
Currency: integer rupees (Rs.), as in the existing catalog. Timestamps: server timestamps (`createdAt`, `updatedAt`). Canonical order status: `placed`, `preparing`, `ready`, `picked_up`, `delivered`, `rejected`, `cancelled` (matches the existing API values).

| Collection | Key fields | Read by | Written by |
|---|---|---|---|
| `users/{uid}` | name, email, phone, role, status, approvalStatus, isDemo, createdAt, updatedAt | the user | API creates it and sets role/status; client may update only `name`, `phone`, `updatedAt` |
| `users/{uid}/addresses/{id}` | label, address, lat, lng, isDefault, instructions, createdAt, updatedAt | the user | client (validated: bounded lat/lng, key allow-list) or API |
| `users/{uid}/favourites/{id}` | restaurantId, menuItemId?, createdAt | the user | client (create/delete only) |
| `users/{uid}/settings/preferences` | language, notificationsEnabled, dietaryTags, updatedAt | the user | client (allow-listed keys only) |
| `riderProfiles/{uid}` | vehicle, approved, isOnline, ratingAverage, lastLocation, lastLocationAt | the rider | API only |
| `orders/{id}/private/pickup` | pickup code (generated at rider acceptance) | nobody (default-deny) | API only |
| `applications/{uid}` | role, submitted fields, fixture refs, status | the applicant | API only |
| `restaurants/{id}` | ownerId, name, cuisine, description, location {lat,lng}, address, phone, deliveryFee, prepTimeLabel, ratingAverage, ratingCount, status (`active`/`paused`/...), acceptingOrders | public if `status == 'active'`; owner always | API only |
| `restaurants/{id}/menuItems/{id}` | restaurantId, ownerId, name, category, price, options[{id,name,priceDelta,available}], available, status (`active`/`archived`), sortOrder, imageRef, tags, rating | public if `status == 'active'`; owner always (also collection-group `menuItems`) | API only |
| `orders/{id}` | customerId, partnerId, restaurantId, riderId (nullable but always present), item/address snapshots, subtotal, deliveryFee, platformFee, total, status, note, createdAt, updatedAt | customer, partner and assigned rider (role claim and matching id) | API only |
| `checkoutAttempts/{id}` | uid, request fingerprint, orderId | nobody (client) | API only |
| `deliveryOffers/{orderId_riderId}` | orderId, riderId, status, expiresAt, pickup/drop-off summary (no contact details) | the addressed rider | API only |
| `deliveryLocations/{orderId}` | customerId, partnerId, riderId, lat, lng, updatedAt, simulated | order participants | API only |
| `reviews/{id}` | orderId, customerId, partnerId, restaurantId, rating, comment, createdAt | author and restaurant owner | API only |
| `rewardLedger/{id}` | userId, orderId or redemptionId, points | the user | API only |
| `vouchers/{id}` | ownerId, value, redeemedAt/orderId | the owner | API only |
| `supportTickets/{id}` | userId, orderId?, message, status | the user | API only |

## Missing items the coordinator must supply or perform
1. **Admin credentials for the API:** Application Default Credentials (`gcloud auth application-default login`) or a service-account JSON kept outside git and referenced by `GOOGLE_APPLICATION_CREDENTIALS`. Against the emulator no credentials are needed; set `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`.
2. **Email/Password sign-in provider** enabled in the Firebase console for `foodmind-d01fc` (Authentication > Sign-in method). Not needed for emulator work.
3. **Firestore database** created in Native mode for `foodmind-d01fc`. A region must be chosen at creation and cannot be changed afterwards. The free tier needs no billing.
4. **Install** the devDependencies listed above, then run the tests.
5. **Rules deployment** after the emulator tests pass and the user approves. Indexes deploy in the same command.

## Contracts the API/core code must honor
- Set the `role` custom claim at registration/approval; the profile document and the claim must agree.
- Every order/delivery document includes `customerId`, `partnerId` and `riderId` (null until assigned); reviews include `customerId` and `partnerId`; menu items include `restaurantId` and `ownerId`.
- Client listeners must use the scoped queries described above, and detach on logout or account switch.
- Use the canonical statuses and integer rupee amounts; menu item archive is `status: 'archived'`, and sold out is `available: false`.
