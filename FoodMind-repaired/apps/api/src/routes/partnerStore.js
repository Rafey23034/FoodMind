const express = require('express');
const catalog = require('../repos/catalog');
const serialize = require('../utils/serialize-catalog');
const { guard, restaurantIdOf } = require('./partnerScope');

// Mounted at /api/v1/partner next to the order routes (no router-wide guard, so unmatched paths fall through).
// PATCH /partner/restaurant/availability stays with the order routes; PATCH /partner/restaurant also accepts acceptingOrders.
const router = express.Router();

router.get('/restaurants', ...guard, async (req, res) => {
  res.json({ restaurants: (await catalog.listOwnerRestaurants(req.user.id)).map(serialize.restaurant) });
});

router.get('/restaurant', ...guard, async (req, res) => {
  res.json({ restaurant: serialize.restaurant(await catalog.ownedRestaurant(req.user.id, restaurantIdOf(req))) });
});

router.patch('/restaurant', ...guard, async (req, res) => {
  const { restaurantId, ...data } = req.body || {};
  const restaurant = await catalog.updateRestaurant({
    ownerId: req.user.id,
    restaurantId: restaurantIdOf({ query: req.query, body: { restaurantId } }),
    data,
  });
  res.json({ restaurant: serialize.restaurant(restaurant) });
});

module.exports = router;
