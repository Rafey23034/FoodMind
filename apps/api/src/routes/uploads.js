const express = require('express');
const config = require('../config');
const uploads = require('../services/uploads');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// POST /uploads/images?kind=menu|store|avatar|proof, multipart/form-data with one file in the "image" field.
router.post('/images', uploads.requireUploadKind, uploads.parseUpload, async (req, res) => {
  const image = await uploads.saveImage({ kind: req.uploadKind, file: req.file });
  const origin = config.uploads.publicUrl || `${req.protocol}://${req.get('host')}`;
  res.status(201).json({ image: { ...image, url: `${origin}${image.path}` } });
});

module.exports = router;
