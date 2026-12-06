const express = require('express');
const { normalizeId } = require('@foodmind/core/src/contracts');
const catalog = require('../repos/catalog');
const serialize = require('../utils/serialize-catalog');
const { badRequest } = require('../errors');
const { guard, restaurantIdOf } = require('./partnerScope');

// Mounted at /api/v1/partner next to the order routes. There is no router-wide guard: unmatched paths must fall through.
// A partner with several restaurants picks one with ?restaurantId= (or in the body).
// Every write is owner-checked in the repo: another partner's restaurant or item is 403, an unknown one 404.
const router = express.Router();
const itemIdOf = req => normalizeId(req.params.itemId, 'menu item id');
const ownerView = (item, restaurant) => serialize.menuItem(item, { restaurantName: restaurant.name, forOwner: true });

async function owned(req) {
  const restaurant = await catalog.ownedRestaurant(req.user.id, restaurantIdOf(req));
  return { restaurant, args: { ownerId: req.user.id, restaurantId: restaurant.id } };
}

router.get('/menu', ...guard, async (req, res) => {
  const { restaurant, args } = await owned(req);
  const items = await catalog.listOwnerMenu(args);
  const shown = req.query.includeArchived === '1' ? items : items.filter(item => item.status !== 'archived');
  res.json({ restaurant: serialize.restaurant(restaurant), items: shown.map(item => ownerView(item, restaurant)) });
});

router.post('/menu', ...guard, async (req, res) => {
  const { restaurant, args } = await owned(req);
  res.status(201).json({ item: ownerView(await catalog.createMenuItem({ ...args, data: req.body }), restaurant) });
});

router.put('/menu/order', ...guard, async (req, res) => {
  const { restaurant, args } = await owned(req);
  const items = await catalog.reorderMenu({ ...args, itemIds: req.body?.itemIds });
  res.json({ items: items.map(item => ownerView(item, restaurant)) });
});

router.patch('/menu/:itemId', ...guard, async (req, res) => {
  const { restaurant, args } = await owned(req);
  res.json({ item: ownerView(await catalog.updateMenuItem({ ...args, itemId: itemIdOf(req), data: req.body }), restaurant) });
});

router.patch('/menu/:itemId/availability', ...guard, async (req, res) => {
  if (typeof req.body?.available !== 'boolean') throw badRequest('Send available as true or false.');
  const { restaurant, args } = await owned(req);
  res.json({ item: ownerView(await catalog.setMenuItemAvailability({ ...args, itemId: itemIdOf(req), available: req.body.available }), restaurant) });
});

// Delete archives the item: it disappears from the customer menu but past orders keep their snapshot.
router.delete('/menu/:itemId', ...guard, async (req, res) => {
  const { restaurant, args } = await owned(req);
  res.json({ item: ownerView(await catalog.archiveMenuItem({ ...args, itemId: itemIdOf(req) }), restaurant) });
});

module.exports = router;
