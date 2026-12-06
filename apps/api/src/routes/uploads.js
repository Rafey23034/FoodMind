const express = require('express');
const config = require('../config');
const uploads = require('../services/uploads');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// POST /uploads/images?kind=menu|store|avatar|proof, multipart/form-data with one file in the "image" field.
router.post('/images', uploads.requireUploadKind, uploads.parseUpload, async (req, res) => {
  const image = await uploads.saveImage({ kind: req.uploadKind, userId: req.user.id, file: req.file });
  const origin = config.uploads.publicUrl || `${req.protocol}://${req.get('host')}`;
  res.status(201).json({ image: { ...image, url: `${origin}${image.path}` } });
});

// GET /uploads/proof/:file. Delivery proof is private: only the rider who uploaded it can read it back.
router.get('/proof/:file', requireRole('rider'), async (req, res) => {
  const file = await uploads.proofPathFor(req.user.id, req.params.file);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(file);
});

module.exports = router;
