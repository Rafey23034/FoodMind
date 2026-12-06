const express = require('express');
const users = require('../repos/users');
const favorites = require('../repos/favorites');
const settings = require('../repos/settings');
const { authenticate, requireRole } = require('../middleware/auth');

// Mounted at /api/v1/account. Profile and settings are for every signed-in role; favourites are for customers.
const router = express.Router();
router.use(authenticate);

// Only name and phone can change; role, email and approval are rejected with 400 PROFILE_FIELD_NOT_EDITABLE.
router.patch('/profile', async (req, res) => {
  res.json({ user: await users.updateProfile(req.user.id, req.body) });
});

router.get('/settings', async (req, res) => {
  res.json({ settings: await settings.getSettings(req.user.id) });
});

router.patch('/settings', async (req, res) => {
  res.json({ settings: await settings.updateSettings(req.user.id, req.body) });
});

const customer = requireRole('customer');

router.get('/rewards', customer, async (req, res) => {
  res.json(await require('../repos/rewards').getSummary({ userId: req.user.id }));
});

router.get('/vouchers', customer, async (req, res) => {
  res.json({ vouchers: await require('../repos/rewards').listVouchers({ userId: req.user.id }) });
});

router.post('/vouchers', customer, async (req, res) => {
  res.status(201).json({ voucher: await require('../repos/rewards').redeemVoucher({ userId: req.user.id }) });
});

router.get('/favourites', customer, async (req, res) => {
  const list = await favorites.listFavourites(req.user.id);
  res.json({
    favourites: list,
    restaurantIds: list.filter(item => !item.menuItemId).map(item => item.restaurantId),
    dishes: list.filter(item => item.menuItemId).map(item => ({ restaurantId: item.restaurantId, menuItemId: item.menuItemId })),
  });
});

router.put('/favourites/restaurants/:restaurantId', customer, async (req, res) => {
  const { created, favourite } = await favorites.addRestaurant(req.user.id, req.params.restaurantId);
  res.status(created ? 201 : 200).json({ favourite });
});

router.delete('/favourites/restaurants/:restaurantId', customer, async (req, res) => {
  res.json(await favorites.removeRestaurant(req.user.id, req.params.restaurantId));
});

router.put('/favourites/dishes/:restaurantId/:menuItemId', customer, async (req, res) => {
  const { created, favourite } = await favorites.addDish(req.user.id, req.params.restaurantId, req.params.menuItemId);
  res.status(created ? 201 : 200).json({ favourite });
});

router.delete('/favourites/dishes/:restaurantId/:menuItemId', customer, async (req, res) => {
  res.json(await favorites.removeDish(req.user.id, req.params.restaurantId, req.params.menuItemId));
});

module.exports = router;
