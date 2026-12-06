const express = require('express');
const { z } = require('zod');
const repos = { orders: require('../repos/orders'), reviews: require('../repos/reviews') };
const orders = require('../services/orders');
const { validate } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// The tracking service checks participant ownership for all three roles.
router.get('/:id/tracking', requireRole('customer', 'partner', 'rider'), async (req, res) => {
  res.json(await orders.trackOrder(req.user, req.params.id));
});
router.use(requireRole('customer'));

const reviewSchema = z.object({
  restaurantRating: z.coerce.number().int().min(1).max(5),
  riderRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  comment: z.string().trim().max(1000).optional().nullable(),
});

const actorOf = user => ({ role: user.role, id: user.id });

// The stable per-checkout id: the `Idempotency-Key` header or `checkoutAttemptId` in the body (`idempotencyKey` is
// the older body name). The repo rejects a missing or malformed one with 400 INVALID_ATTEMPT_ID.
const attemptIdOf = req => req.get('Idempotency-Key') || req.body?.checkoutAttemptId || req.body?.idempotencyKey;

router.post('/quote', async (req, res) => {
  const { restaurantId, items, voucherId } = req.body || {};
  const quote = await repos.orders.quote({ customerId: req.user.id, restaurantId, items, voucherId });
  res.json({ quote: { ...quote, lines: quote.items } });
});

router.post('/', async (req, res) => {
  const order = await repos.orders.createOrder({ customerId: req.user.id, checkoutAttemptId: attemptIdOf(req), request: req.body });
  res.status(201).json({ order: await orders.presentOne(req.user, order) });
});

router.get('/', async (req, res) => {
  res.json({ orders: await orders.listFor(req.user) });
});

router.get('/:id', async (req, res) => {
  res.json({ order: await orders.getFor(req.user, req.params.id) });
});


router.post('/:id/cancel', async (req, res) => {
  const order = await repos.orders.transitionOrder({ orderId: req.params.id, actor: actorOf(req.user), to: 'cancelled' });
  res.json({ order: await orders.presentOne(req.user, order) });
});

const saveReview = mode => async (req, res) => {
  await repos.reviews.saveReview({ customerId: req.user.id, orderId: req.params.id, mode, ...req.body });
  res.status(mode === 'create' ? 201 : 200).json({ order: await orders.getFor(req.user, req.params.id) });
};

router.post('/:id/review', validate(reviewSchema), saveReview('create'));
router.put('/:id/review', validate(reviewSchema), saveReview('edit'));

module.exports = router;
