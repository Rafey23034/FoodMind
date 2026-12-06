const express = require('express');
const { z } = require('zod');
const cart = require('../repos/cart');
const { HttpError } = require('../errors');
const { validate } = require('../middleware/validate');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('customer'));

const text = max => z.string().trim().max(max);
const lineSchema = z.object({
  id: text(128).min(1),
  dishId: text(128).min(1).optional(),
  restaurantId: text(128).min(1),
  restaurant: text(120).optional().nullable(),
  name: text(120).min(1),
  subtitle: text(160).optional().nullable(),
  option: text(120).optional().nullable(),
  optionIds: z.array(text(64).min(1)).max(10).default([]),
  price: z.number().int().min(0).max(1000000),
  rating: z.number().min(0).max(5).optional().nullable(),
  symbol: text(16).optional().nullable(),
  quantity: z.number().int().min(1).max(99),
});
const cartSchema = z.object({
  items: z.array(lineSchema).max(50),
  note: text(300).optional().default(''),
  voucherId: text(128).min(1).optional().nullable(),
});

router.get('/', async (req, res) => {
  res.json({ cart: await cart.getCart({ userId: req.user.id }) });
});

// Replaces the whole cart (the apps send their full cart after every change).
router.put('/', validate(cartSchema), async (req, res) => {
  const { items, note, voucherId } = req.body;
  if (new Set(items.map(item => item.restaurantId)).size > 1) {
    throw new HttpError(400, 'A cart can only hold dishes from one restaurant.', undefined, 'CART_MIXED_RESTAURANTS');
  }
  res.json({ cart: await cart.saveCart({ userId: req.user.id, items, note, voucherId: voucherId || null }) });
});

router.delete('/', async (req, res) => {
  res.json({ cart: await cart.clearCart({ userId: req.user.id }) });
});

module.exports = router;
