const express = require('express');
const applications = require('../repos/applications');
const users = require('../repos/users');
const serialize = require('../utils/serialize-catalog');
const { locate } = require('../utils/locate');
const { notFound } = require('../errors');
const { authenticate, requireRole } = require('../middleware/auth');

// Mounted at /api/v1/applications: partner and rider onboarding. Fictional document fixtures only.
const router = express.Router();
const applicant = [authenticate, requireRole('partner', 'rider')];

// There is no admin console. The simulated approval exists for demos and the emulator only, and says so in its response.
const demoApprovalEnabled = () => Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST) || process.env.ALLOW_DEMO_APPROVAL === '1';

router.post('/', ...applicant, async (req, res) => {
  const input = { ...req.body };
  // A restaurant needs a position for delivery distance: use the map pin when sent, otherwise look the address up.
  if (req.user.role === 'partner' && input.lat === undefined && input.lng === undefined && typeof input.address === 'string' && input.address.trim()) {
    const { lat, lng } = await locate(input.address);
    Object.assign(input, { lat, lng });
  }
  const { created, application } = await applications.submitApplication({ user: req.user, input });
  res.status(created ? 201 : 200).json({ application: serialize.application(application) });
});

router.get('/me', ...applicant, async (req, res) => {
  res.json({ application: serialize.application(await applications.getApplication(req.user.id)) });
});

router.post('/demo-approve', (req, res, next) => (demoApprovalEnabled() ? next() : next(notFound('Route not found.'))), ...applicant, async (req, res) => {
  const application = await applications.demoApprove(req.user.id);
  res.json({
    demo: true,
    simulated: true,
    message: 'Simulated approval for demos only. There is no real identity or document verification.',
    application: serialize.application(application),
    user: await users.getUser(req.user.id),
  });
});

module.exports = router;
