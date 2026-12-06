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

`url` is absolute, so it can be used where the API expects a web link, for example `proofPhotoUrl` on `POST /rider/orders/:id/delivered` (that field accepts `http(s)://` links). The image is then shown with a plain `<Image source={{ uri: url }} />`.

Calling it from the apps (not wired into any screen yet):

```js
const form = new FormData();
form.append('image', { uri, name: 'photo.jpg', type: 'image/jpeg' }); // React Native; on web append a File/Blob
await fetch(`${API_URL}/api/v1/uploads/images?kind=proof`, { method: 'POST', headers: { Authorization: `Bearer ${idToken}` }, body: form });
```

Do not set `Content-Type` yourself; the runtime adds the multipart boundary.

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

`GET /uploads/<kind>/<file>` is served by `express.static` from the upload folder with `X-Content-Type-Options: nosniff`, a 7-day cache and no directory listing.

## Configuration (`apps/api/.env`)

| Variable | Default | |
|---|---|---|
| `UPLOAD_DIR` | `apps/api/uploads` (git-ignored) | where files are written |
| `UPLOAD_MAX_BYTES` | `2097152` | size limit |
| `UPLOAD_PUBLIC_URL` | taken from the request | set to the API's public address behind a proxy |

## Limitations (deliberate, for a course project)

- **Local disk, not Cloud Storage.** Cloud Storage for Firebase needs the paid (Blaze) plan and billing must stay off, so files live on the machine that runs the API. They are lost if that machine or folder is replaced, and they are not shared between several API instances.
- **Public by link.** Anyone who has the (unguessable) URL can view the image; there is no per-user access check on `GET /uploads/...`. Do not upload sensitive real documents; use fixtures.
- Uploads are not linked to Firestore documents and orphaned files are never cleaned up. Saving an uploaded URL on a menu item, store or profile needs those routes to accept the field (today only `proofPhotoUrl` accepts a link).
- No rate limit beyond the size and one-file limits.
