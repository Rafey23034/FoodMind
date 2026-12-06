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
async function saveImage({ kind, file }) {
  if (!file) throw new HttpError(400, 'Choose an image to upload.', undefined, 'NO_FILE');
  const contentType = detectImageType(file.buffer);
  if (!contentType || contentType !== file.mimetype) {
    throw new HttpError(400, 'That file is not a valid JPEG, PNG or WebP image.', undefined, 'INVALID_IMAGE');
  }
  const name = `${crypto.randomUUID().replaceAll('-', '')}.${EXTENSIONS[contentType]}`;
  const folder = path.join(config.uploads.dir, kind);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, name), file.buffer, { flag: 'wx' });
  return { kind, file: name, contentType, size: file.buffer.length, path: `/uploads/${kind}/${name}` };
}

module.exports = { KINDS, detectImageType, parseUpload, requireUploadKind, saveImage };
