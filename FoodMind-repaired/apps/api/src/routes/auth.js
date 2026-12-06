const express = require('express');
const { z } = require('zod');
const auth = require('../services/auth');
const { validate } = require('../middleware/validate');
const { authenticateIdentity } = require('../middleware/auth');
const { notFound } = require('../errors');

const router = express.Router();

const profileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(20).optional().nullable(),
  role: z.enum(auth.ROLES),
});

router.post('/profile', authenticateIdentity, validate(profileSchema), async (req, res) => {
  const { created, user } = await auth.createProfile(req.identity, req.body);
  res.status(created ? 201 : 200).json({ user });
});

router.get('/me', authenticateIdentity, (req, res) => {
  if (!req.user) throw notFound('Finish creating your profile first.', 'PROFILE_REQUIRED');
  res.json({ user: auth.toApiUser(req.user, req.profile) });
});

module.exports = router;
