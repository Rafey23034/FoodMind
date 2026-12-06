const express = require('express');
const { z } = require('zod');
const repos = require('../repos');
const dispatch = require('../repos/dispatch');
const riders = require('../services/riders');
const { validate } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { riderStatus, riderOffer, riderOrder } = require('../utils/serialize-rider');

const router = express.Router();
router.use(authenticate, requireRole('rider'));

const onlineSchema = z.object({ isOnline: z.boolean() });
const pingSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracyM: z.coerce.number().min(0).max(65535).optional(),
  simulated: z.boolean().optional(),
});
const respondSchema = z.object({ action: z.enum(['accept', 'decline']) });
const pickupSchema = z.object({ code: z.string().trim().min(1).max(10) });
// Proof of delivery is a web link: an uploaded private proof (see /uploads/proof) or a legacy/fixture reference.
const deliveredSchema = z.object({
  proofPhotoUrl: z.string().trim().max(500).regex(/^(https?:\/\/|fixture:)\S+$/, 'Use a web link or a fixture reference.').optional().nullable(),
});

const statusOf = async riderId => riderStatus(await repos.riders.requireProfile(riderId));

// The rider's own last position rides along as rider.location so the app can refresh its map when it moves.
async function serializeAssigned(riderId, order) {
  const location = await repos.riders.getOrderLocation({ orderId: order.id, actor: { role: 'rider', id: riderId } }).catch(() => null);
  return riderOrder(order, { riderLocation: location });
}

router.get(['/status', '/profile'], async (req, res) => {
  res.json({ rider: await statusOf(req.user.id) });
});

router.patch('/online', validate(onlineSchema), async (req, res) => {
  await riders.setOnline(req.user.id, req.body.isOnline);
  res.json({ rider: await statusOf(req.user.id) });
});

router.post('/location', validate(pingSchema), async (req, res) => {
  const result = await riders.ping(req.user.id, req.body);
  res.json({ rider: riderStatus(result.profile), orderId: result.orderId, throttled: Boolean(result.throttled) });
});

router.get('/offers/current', async (req, res) => {
  const offer = await dispatch.getCurrentOffer(req.user.id);
  res.json({ offer: offer ? riderOffer(offer) : null });
});

router.post('/offers/:id/respond', validate(respondSchema), async (req, res) => {
  const result = await riders.respond(req.user.id, req.params.id, req.body.action);
  if (result.declined) return res.json({ orderId: result.orderId, declined: true });
  return res.json({ orderId: result.orderId, order: await serializeAssigned(req.user.id, result.order) });
});

router.get('/orders', async (req, res) => {
  const orders = await repos.riders.listAssignedOrders(req.user.id);
  res.json({ orders: orders.map(order => riderOrder(order)) });
});

router.get('/orders/active', async (req, res) => {
  const order = await repos.riders.getActiveOrder(req.user.id);
  res.json({ order: order ? await serializeAssigned(req.user.id, order) : null });
});

router.get('/orders/:id', async (req, res) => {
  const order = await repos.riders.getAssignedOrder(req.user.id, req.params.id);
  res.json({ order: await serializeAssigned(req.user.id, order) });
});

router.post('/orders/:id/pickup', validate(pickupSchema), async (req, res) => {
  const order = await riders.pickup(req.user.id, req.params.id, req.body.code);
  res.json({ order: await serializeAssigned(req.user.id, order) });
});

router.post('/orders/:id/delivered', validate(deliveredSchema), async (req, res) => {
  const order = await riders.delivered(req.user.id, req.params.id, req.body.proofPhotoUrl);
  res.json({ order: await serializeAssigned(req.user.id, order) });
});

router.get('/earnings', async (req, res) => {
  res.json(await repos.riders.getEarningsSummary({ riderId: req.user.id }));
});

module.exports = router;
