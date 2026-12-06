const express = require('express');
const { z } = require('zod');
const repos = { orders: require('../repos/orders'), catalog: require('../repos/catalog') };
const orders = require('../services/orders');
const { validate } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');
const { notFound } = require('../errors');

const router = express.Router();
router.use(authenticate, requireRole('partner'));

const acceptSchema = z.object({
  prepMinutes: z.coerce.number().int().min(5).max(180).default(20),
});

const rejectSchema = z.object({
  reason: z.string().trim().max(200).optional().nullable(),
});

const delaySchema = z.object({
  minutes: z.coerce.number().int().min(1).max(120),
});

const availabilitySchema = z.object({
  isAccepting: z.boolean(),
});

const actorOf = user => ({ role: 'partner', id: user.id });

// Asks the dispatch module (owned by the rider work, repos/dispatch.js) to offer a ready order to riders.
// Resolved on every call so it works as soon as that module exists; until then, and on any dispatch failure,
// the order simply waits in the open deliveries list. It never fails the partner's request.
async function offerToRiders(order) {
  let dispatch;
  try {
    dispatch = require('../repos/dispatch');
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND' || !String(error.message).includes('repos/dispatch')) throw error;
    return;
  }
  if (typeof dispatch.offerToRiders !== 'function') return;
  try {
    await dispatch.offerToRiders(order);
  } catch (error) {
    console.error('Could not offer the ready order to riders:', error.message);
  }
}

router.get('/dashboard', async (req, res) => {
  const restaurant = await repos.catalog.getRestaurantByOwner(req.user.id);
  if (!restaurant) throw notFound('No restaurant is linked to this partner account.');
  const stats = await repos.orders.partnerStats({ partnerId: req.user.id });
  res.json({
    restaurant: {
      ...restaurant,
      isAcceptingOrders: restaurant.acceptingOrders === true,
      // Field names the existing apps read; the data now lives in Firestore camelCase fields.
      address_line: restaurant.address ?? null,
      city: restaurant.city ?? null,
      logo_url: restaurant.logoUrl ?? null,
      cover_url: restaurant.coverUrl ?? null,
    },
    stats,
  });
});

router.get('/orders', async (req, res) => {
  res.json({ orders: await orders.listFor(req.user) });
});

router.get('/orders/:id', async (req, res) => {
  res.json({ order: await orders.getFor(req.user, req.params.id) });
});

router.post('/orders/:id/accept', validate(acceptSchema), async (req, res) => {
  const order = await repos.orders.transitionOrder({ orderId: req.params.id, actor: actorOf(req.user), to: 'preparing', prepMinutes: req.body.prepMinutes });
  res.json({ order: await orders.presentOne(req.user, order) });
});

router.post('/orders/:id/reject', validate(rejectSchema), async (req, res) => {
  const order = await repos.orders.transitionOrder({ orderId: req.params.id, actor: actorOf(req.user), to: 'rejected', reason: req.body.reason });
  res.json({ order: await orders.presentOne(req.user, order) });
});

router.post('/orders/:id/ready', async (req, res) => {
  const order = await repos.orders.transitionOrder({ orderId: req.params.id, actor: actorOf(req.user), to: 'ready' });
  if (!order.riderId) await offerToRiders(order);
  res.json({ order: await orders.presentOne(req.user, order) });
});

router.post('/orders/:id/delay', validate(delaySchema), async (req, res) => {
  const order = await repos.orders.delayOrder({ orderId: req.params.id, actor: actorOf(req.user), minutes: req.body.minutes });
  res.json({ order: await orders.presentOne(req.user, order) });
});

router.patch('/restaurant/availability', validate(availabilitySchema), async (req, res) => {
  const { acceptingOrders } = await repos.catalog.setAcceptingOrders({ ownerId: req.user.id, accepting: req.body.isAccepting });
  res.json({ isAcceptingOrders: acceptingOrders });
});

module.exports = router;
