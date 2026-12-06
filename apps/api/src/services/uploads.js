const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const config = require('../config');
const { HttpError } = require('../errors');

// Image uploads. multer reads one file from the multipart body into memory (never trusting the client's file name or MIME
// type for anything but a first filter); the bytes are then checked against the real image signatures and written to
// UPLOAD_DIR/<kind>/<random>.<ext>. The extension always comes from the detected type.
// Cloud Storage for Firebase needs the paid plan, so the files live on the API's disk; see docs/implementation/UPLOADS.md.

// Which roles may upload each kind of image.
const KINDS = Object.freeze({
  menu: ['partner'],
  store: ['partner'],
  avatar: ['customer', 'partner', 'rider'],
  proof: ['rider'],
});

const EXTENSIONS = Object.freeze({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' });

// Delivery proof is private: files live under proof/<ownerId>/ and are read back through an authenticated route, not /uploads.
const PROOF_ROUTE = '/api/v1/uploads/proof';
const PROOF_FILE = /^[0-9a-f]{32}\.(?:jpg|png|webp)$/;

// Detects the image type from its first bytes; null when it is not a JPEG, PNG or WebP.
function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.uploads.maxBytes, files: 1, fields: 4, parts: 6 },
  fileFilter(req, file, callback) {
    if (EXTENSIONS[file.mimetype]) return callback(null, true);
    return callback(new HttpError(415, 'Only JPEG, PNG or WebP images can be uploaded.', undefined, 'UNSUPPORTED_IMAGE_TYPE'));
  },
}).single('image');

// Runs the multer parser and turns its errors into the API's own error shape.
function parseUpload(req, res, next) {
  parser(req, res, error => {
    if (!error) return next();
    if (error instanceof HttpError) return next(error);
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        const megabytes = Math.round((config.uploads.maxBytes / (1024 * 1024)) * 10) / 10;
        return next(new HttpError(413, `The image is too large. The limit is ${megabytes} MB.`, undefined, 'IMAGE_TOO_LARGE'));
      }
      if (error.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(new HttpError(400, 'Send exactly one image in the "image" field.', undefined, 'UNEXPECTED_FILE'));
      }
      return next(new HttpError(400, 'The upload could not be read.', undefined, 'INVALID_UPLOAD'));
    }
    return next(new HttpError(400, 'The upload could not be read.', undefined, 'INVALID_UPLOAD'));
  });
}

// Checks `kind` and the caller's role before the request body is read.
function requireUploadKind(req, res, next) {
  const kind = typeof req.query.kind === 'string' ? req.query.kind : '';
  if (!Object.hasOwn(KINDS, kind)) {
    return next(new HttpError(400, `kind must be one of: ${Object.keys(KINDS).join(', ')}.`, undefined, 'INVALID_UPLOAD_KIND'));
  }
  if (!KINDS[kind].includes(req.user.role)) {
    return next(new HttpError(403, 'Your account cannot upload this kind of image.', undefined, 'FORBIDDEN'));
  }
  req.uploadKind = kind;
  return next();
}

// Validates the parsed file and writes it to disk. Resolves { kind, file, contentType, size, path }.
// Proof images are stored per owner and returned with the protected route instead of a public /uploads link.
async function saveImage({ kind, userId, file }) {
  if (!file) throw new HttpError(400, 'Choose an image to upload.', undefined, 'NO_FILE');
  const contentType = detectImageType(file.buffer);
  if (!contentType || contentType !== file.mimetype) {
    throw new HttpError(400, 'That file is not a valid JPEG, PNG or WebP image.', undefined, 'INVALID_IMAGE');
  }
  const name = `${crypto.randomUUID().replaceAll('-', '')}.${EXTENSIONS[contentType]}`;
  const folder = kind === 'proof' ? path.join(config.uploads.dir, 'proof', String(userId)) : path.join(config.uploads.dir, kind);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, name), file.buffer, { flag: 'wx' });
  const publicPath = kind === 'proof' ? `${PROOF_ROUTE}/${name}` : `/uploads/${kind}/${name}`;
  return { kind, file: name, contentType, size: file.buffer.length, path: publicPath };
}

// The proof file name in a link the API handed out (absolute URL or path), or null for anything else.
function proofFileName(url) {
  if (!url) return null;
  let pathname;
  try { pathname = new URL(String(url), 'http://local').pathname; }
  catch { return null; }
  if (!pathname.startsWith(PROOF_ROUTE + '/')) return null;
  const name = pathname.slice(PROOF_ROUTE.length + 1);
  return PROOF_FILE.test(name) ? name : null;
}

// A rider may only attach a proof photo they uploaded themselves; other http(s) links stay metadata only (legacy/demo).
async function assertOwnedProof(userId, url) {
  const name = proofFileName(url);
  if (!name) return url ?? null;
  try { await fs.access(path.join(config.uploads.dir, 'proof', String(userId), name)); }
  catch { throw new HttpError(400, 'Upload the proof photo before completing the delivery.', undefined, 'INVALID_PROOF'); }
  return url;
}

// Absolute path of a rider's own proof file; throws 404 for unknown names or a missing file.
async function proofPathFor(userId, file) {
  if (!PROOF_FILE.test(String(file || ''))) throw new HttpError(404, 'Not found.');
  const full = path.join(config.uploads.dir, 'proof', String(userId), String(file));
  try { await fs.access(full); } catch { throw new HttpError(404, 'Not found.'); }
  return full;
}

module.exports = { KINDS, detectImageType, parseUpload, requireUploadKind, saveImage, proofFileName, assertOwnedProof, proofPathFor };
