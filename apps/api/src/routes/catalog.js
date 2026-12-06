const express = require('express');
const { normalizeId } = require('@foodmind/core/src/contracts');
const catalog = require('../repos/catalog');
const serialize = require('../utils/serialize-catalog');
const { notFound } = require('../errors');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
// Mounted at /api/v1, so guard only its own paths. Any signed-in role may browse the catalog.
router.use(['/restaurants', '/menu-items', '/cuisines', '/tags'], authenticate);

const activeRestaurant = async rawId => {
  const restaurant = await catalog.getRestaurant(normalizeId(rawId, 'restaurant id'));
  if (!restaurant) throw notFound('Restaurant not found.');
  return restaurant;
};

router.get('/restaurants', async (req, res) => {
  res.json({ restaurants: (await catalog.listActiveRestaurants()).map(serialize.restaurant) });
});

router.get('/restaurants/:id', async (req, res) => {
  res.json({ restaurant: serialize.restaurant(await activeRestaurant(req.params.id)) });
});

router.get('/restaurants/:id/menu', async (req, res) => {
  const restaurant = await activeRestaurant(req.params.id);
  const items = await catalog.listMenuItems(restaurant.id);
  res.json({
    restaurant: serialize.restaurant(restaurant),
    items: items.map(item => serialize.menuItem(item, { restaurantName: restaurant.name })),
  });
});

router.get('/restaurants/:restaurantId/menu-items/:id', async (req, res) => {
  const restaurant = await activeRestaurant(req.params.restaurantId);
  const item = await catalog.getMenuItem(restaurant.id, normalizeId(req.params.id, 'menu item id'));
  if (!item) throw notFound('Menu item not found.');
  res.json({ item: serialize.menuItem(item, { restaurantName: restaurant.name }) });
});

// Item ids are only unique within a restaurant: pass ?restaurantId= to be exact, otherwise the first match is returned.
router.get('/menu-items/:id', async (req, res) => {
  const itemId = normalizeId(req.params.id, 'menu item id');
  let found;
  if (req.query.restaurantId) {
    const restaurant = await activeRestaurant(String(req.query.restaurantId));
    const item = await catalog.getMenuItem(restaurant.id, itemId);
    found = item && { restaurant, item };
  } else {
    found = await catalog.findMenuItem(itemId);
  }
  if (!found) throw notFound('Menu item not found.');
  res.json({ item: serialize.menuItem(found.item, { restaurantName: found.restaurant.name }) });
});

router.get('/cuisines', async (req, res) => {
  res.json({ cuisines: await catalog.listCuisines() });
});

router.get('/tags', async (req, res) => {
  res.json({ tags: await catalog.listTags() });
});

module.exports = router;
