# Image uploads (multer)

The API accepts image uploads with [multer](https://github.com/expressjs/multer) 2.x. Code: `apps/api/src/services/uploads.js`, `apps/api/src/routes/uploads.js`, tests `apps/api/test/uploads.test.js`.

## Endpoint

`POST /api/v1/uploads/images?kind=<kind>` with `Authorization: Bearer <Firebase ID token>` and a `multipart/form-data` body that has **one file in the field `image`**.

| kind | who may upload |
|---|---|
| `menu` | partner |
| `store` | partner |
| `avatar` | customer, partner, rider |
| `proof` | rider (delivery proof photo) |

Success, `201`:

```json
{ "image": { "kind": "menu", "file": "4ca48e20abce4a08aed386e3f1bef0ab.png", "contentType": "image/png", "size": 70,
             "path": "/uploads/menu/4ca48e20abce4a08aed386e3f1bef0ab.png", "url": "http://localhost:3001/uploads/menu/4ca48e20abce4a08aed386e3f1bef0ab.png" } }
```

`url` is absolute. Menu, store and avatar links are public and are saved on Firestore documents (`menuItems.imageUrl`, `restaurants.logoUrl`/`coverUrl`, `users.avatarUrl`) and shown with a plain `<Image source={{ uri: url }} />`. Delivery proof is private: it is written under `UPLOAD_DIR/proof/<ownerId>/` and its `path` is `/api/v1/uploads/proof/<file>` instead of a public `/uploads` link.

The apps upload through the shared helper, so screens never build the form themselves:

```js
import { uploadImage } from '@foodmind/ui/src/redux/apiThunks';
const result = await dispatch(uploadImage('proof', { uri, name: 'photo.jpg', mimeType: 'image/jpeg' }));
if (result.ok) save(result.image.url); // only a link the server returned is ever stored
```

`uploadImage` returns `{ ok: true, image }`, `NOT_SIGNED_IN`, or `{ ok: false, error }`; a refused upload never becomes a local success. On web the picker's `data:`/`blob:` URI is read into a real Blob before sending. Do not set `Content-Type` yourself; the runtime adds the multipart boundary.

## Rules enforced by the API

- The caller must be signed in, and `kind` and the role are checked **before** the body is read.
- One file, field name `image`, at most `UPLOAD_MAX_BYTES` (default 2 MB). Only JPEG, PNG and WebP; SVG, GIF and anything else are refused.
- The bytes must really be one of those formats (signature check) and match the declared type. The stored extension comes from the detected type, never from the client's file name. Files are not decoded or re-encoded.
- Files get random 128-bit names and are written to `UPLOAD_DIR/<kind>/`.

| Status | `code` | Meaning |
|---|---|---|
| 400 | `INVALID_UPLOAD_KIND` | missing or unknown `kind` |
| 400 | `NO_FILE`, `UNEXPECTED_FILE`, `INVALID_UPLOAD` | no file, wrong field name or more than one file, unreadable body |
| 400 | `INVALID_IMAGE` | not a real JPEG/PNG/WebP, or does not match the declared type |
| 401 / 403 | | not signed in / role not allowed for this `kind` |
| 413 | `IMAGE_TOO_LARGE` | over the size limit |
| 415 | `UNSUPPORTED_IMAGE_TYPE` | declared type is not JPEG, PNG or WebP |

## Serving

`GET /uploads/<kind>/<file>` is served by `express.static` from the upload folder with `X-Content-Type-Options: nosniff`, a 7-day cache and no directory listing. `/uploads/proof` is blocked there on purpose.

Delivery proof is read through `GET /api/v1/uploads/proof/:file` with an `Authorization` header. It requires a rider account and serves only the caller's own folder; unknown files and other riders' files are `404`. The response is `nosniff` with `Cache-Control: private, no-store`. The shared `ProofImage` uses native image headers or a temporary web object URL. Both send the token only to the configured API. `completeApiOrder` sends the stored private URL as `proofPhotoUrl`, and `POST /rider/orders/:id/delivered` refuses a private proof link the rider did not upload. External `http(s)` proof links (fixtures/legacy) are still accepted as metadata only.

## Where uploads are used

| Screen | Kind | Field saved |
|---|---|---|
| Edit profile (customer or rider) | `avatar` | `users.avatarUrl` |
| Edit restaurant profile / approved onboarding logo | `store` | `restaurants.logoUrl` and `coverUrl` |
| Add/edit menu item | `menu` | `menuItems.imageUrl` |
| Complete delivery | `proof` | `orders.proofPhotoUrl` (private link) |

Identity and business documents in onboarding remain fixture references in `apps/api/src/repos/applications.js`; only images use this endpoint.

## Configuration (`apps/api/.env`)

| Variable | Default | |
|---|---|---|
| `UPLOAD_DIR` | `apps/api/uploads` (git-ignored) | where files are written |
| `UPLOAD_MAX_BYTES` | `2097152` | size limit |
| `UPLOAD_PUBLIC_URL` | taken from the request | set to the API's public address behind a proxy |

## Limitations (deliberate, for a course project)

- **Local disk, not Cloud Storage.** Cloud Storage for Firebase needs the paid (Blaze) plan and billing must stay off, so files live on the machine that runs the API. They are lost if that machine or folder is replaced, and they are not shared between several API instances.
- **Public by link, except proof.** Anyone who has an (unguessable) menu/store/avatar URL can view the image; proof is the exception and needs the rider's token. Do not upload sensitive real documents; use fixtures.
- Uploads are not cleaned up when a menu item, store, profile or order is deleted, so orphaned files can remain. There is no image resizing or re-encoding.
- No rate limit beyond the size and one-file limits.
