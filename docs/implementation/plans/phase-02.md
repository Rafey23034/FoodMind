# Phase 02 plan - Firebase Authentication (with Phase 03 data-layer groundwork)

Approved under the standing authorization (2026-12-06). Executed in parallel by three workstreams with disjoint ownership (see `TASK_REGISTER.md`).

## Contract (all workstreams must honor)
- Identity: Firebase Auth Email/Password. Clients register/sign in with the Firebase JS SDK, then send `Authorization: Bearer <Firebase ID token>` to the API. There is no custom JWT, bcrypt password, or refresh endpoint any more; the SDK refreshes tokens.
- Role: Firebase custom claim `role` in `customer | partner | rider`, set only by the API (Admin SDK). `users/{uid}` Firestore doc mirrors `{ role, name, email, phone, approvalStatus, createdAt, updatedAt, isDemo? }`. A role is set once; changing it is 409.
- `POST /auth/profile` (valid ID token, no claim yet): body `{ name, phone?, role }` creates `users/{uid}`, sets the claim (customer: approvalStatus `approved`; partner/rider: `pending` until the application/approval flow in later phases; sign-in works but partner/rider workspaces stay in onboarding), returns `{ user }`. Client then calls `getIdToken(true)`.
- `GET /auth/me`: 200 `{ user }`; 401 `{ error, code: 'UNAUTHENTICATED' }` for missing/invalid/expired token; 404 `{ code: 'PROFILE_REQUIRED' }` for a valid token without profile; 403 for role mismatches via `requireRole`.
- `req.user = { id: uid (string), role, email, name, approvalStatus }`.
- API user shape returned to clients: `{ id, name, email, role, phone, avatarUrl, approvalStatus }`.
- Client error kinds (core): `invalid-credentials`, `email-in-use`, `weak-password`, `network`, `service`, `unknown`, each with a user-facing message.
- Client state: Redux `auth.user` keeps only the serializable profile (no tokens, no passwords). Per-user caches are cleared on logout/account switch; stale async results are ignored (request-sequence guard).
- Emulators for tests: Auth 9099, Firestore 8080. JDK 21 is required for the Firestore emulator (`$env:JAVA_HOME` set to `C:\Users\Syed Hashim Abbas\AppData\Local\Temp\opencode\jdk21\jdk-21.0.13.1+2`).
- Legacy (MySQL) data routes: not removed in this phase; they must not be reachable without a verified Firebase identity. Services that still need a numeric id may resolve it from `req.user.email` through one temporary helper; this helper is deleted in Phases 04-05.
