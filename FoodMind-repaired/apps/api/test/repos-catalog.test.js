const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { EMULATOR_SKIP, seedWorld } = require('./repos-helpers');

const rejectsWith = (promise, status, code) => assert.rejects(promise, error => {
  assert.equal(error.status, status, `expected status ${status}, got ${error.status}: ${error.message}`);
  if (code) assert.equal(error.code, code);
  return true;
});

describe('Firestore catalog repo (emulator)', { skip: EMULATOR_SKIP }, () => {
  const { adminDb } = require('../src/firebase');
  const { catalog } = require('../src/repos');

  it('lists only active restaurants and hides paused ones from public reads', async () => {
    const w = await seedWorld();
    const ids = (await catalog.listActiveRestaurants()).map(restaurant => restaurant.id);
    assert.ok(ids.includes(w.restaurantId));
    assert.ok(ids.includes(w.restaurant2Id));
    assert.ok(!ids.includes(w.pausedRestaurantId));

    const one = await catalog.getRestaurant(w.restaurantId);
    assert.equal(one.id, w.restaurantId);
    assert.equal(one.ownerId, w.partnerId);
    assert.equal(await catalog.getRestaurant(w.pausedRestaurantId), null);
    assert.equal(await catalog.getRestaurant('missing'), null);
  });

  it('lists active menu items sorted, excluding archived; availableOnly hides sold out', async () => {
    const w = await seedWorld();
    const items = await catalog.listMenuItems(w.restaurantId);
    assert.deepEqual(items.map(item => item.id), [w.pasta, w.burger, w.soldOut]);
    assert.equal(items[2].available, false);
    assert.deepEqual((await catalog.listMenuItems(w.restaurantId, { availableOnly: true })).map(item => item.id), [w.pasta, w.burger]);
    assert.equal((await catalog.getMenuItem(w.restaurantId, w.pasta)).name, 'Creamy Pasta');
    assert.equal(await catalog.getMenuItem(w.restaurantId, w.archived), null);
    assert.equal(await catalog.getMenuItem(w.restaurantId, w.foreign), null);
    assert.deepEqual(await catalog.listMenuItems(w.pausedRestaurantId), []);
  });

  it('shows owners their whole menu including archived items, and nobody else', async () => {
    const w = await seedWorld();
    const menu = await catalog.listOwnerMenu({ ownerId: w.partnerId, restaurantId: w.restaurantId });
    assert.equal(menu.length, 4);
    await rejectsWith(catalog.listOwnerMenu({ ownerId: w.partner2Id, restaurantId: w.restaurantId }), 403);
    await rejectsWith(catalog.listOwnerMenu({ ownerId: w.partnerId, restaurantId: 'missing' }), 404);
    assert.equal((await catalog.getRestaurantByOwner(w.partner2Id)).id, w.restaurant2Id);
    assert.equal(await catalog.getRestaurantByOwner('nobody'), null);
  });

  it('creates menu items with the fields the rules require', async () => {
    const w = await seedWorld();
    const item = await catalog.createMenuItem({
      ownerId: w.partnerId, restaurantId: w.restaurantId,
      data: { name: ' Fries ', category: 'Sides', price: 250, options: [{ name: 'Cheese', priceDelta: 50 }], restaurantId: 'hacked', ownerId: 'hacked', status: 'archived' },
    });
    assert.equal(item.restaurantId, w.restaurantId);
    assert.equal(item.ownerId, w.partnerId);
    assert.equal(item.status, 'active');
    assert.equal(item.available, true);
    assert.equal(item.name, 'Fries');
    assert.equal(item.options[0].available, true);
    assert.equal(typeof item.options[0].id, 'string');
    assert.equal((await catalog.getMenuItem(w.restaurantId, item.id)).price, 250);

    await rejectsWith(catalog.createMenuItem({ ownerId: w.partner2Id, restaurantId: w.restaurantId, data: { name: 'X', category: 'Y', price: 10 } }), 403);
    await rejectsWith(catalog.createMenuItem({ ownerId: w.partnerId, restaurantId: 'missing', data: { name: 'X', category: 'Y', price: 10 } }), 404);
    for (const bad of [{ name: '', category: 'Y', price: 10 }, { name: 'X', category: 'Y', price: 10.5 }, { name: 'X', category: 'Y', price: 0 }, { name: 'X', category: 'Y', price: 10, options: [{ name: 'o', priceDelta: -1 }] }]) {
      await rejectsWith(catalog.createMenuItem({ ownerId: w.partnerId, restaurantId: w.restaurantId, data: bad }), 400);
    }
  });

  it('only lets the owner edit, archive or toggle an item', async () => {
    const w = await seedWorld();
    const other = { ownerId: w.partner2Id, restaurantId: w.restaurantId, itemId: w.pasta };
    await rejectsWith(catalog.updateMenuItem({ ...other, data: { price: 1 } }), 403);
    await rejectsWith(catalog.setMenuItemAvailability({ ...other, available: false }), 403);
    await rejectsWith(catalog.archiveMenuItem(other), 403);
    assert.equal((await catalog.getMenuItem(w.restaurantId, w.pasta)).price, 1000);

    const mine = { ownerId: w.partnerId, restaurantId: w.restaurantId, itemId: w.pasta };
    const updated = await catalog.updateMenuItem({ ...mine, data: { price: 1100, name: 'Pasta v2', ownerId: 'hacked', restaurantId: 'hacked', status: 'archived' } });
    assert.equal(updated.price, 1100);
    assert.equal(updated.name, 'Pasta v2');
    assert.equal(updated.ownerId, w.partnerId);
    assert.equal(updated.status, 'active');
    await rejectsWith(catalog.updateMenuItem({ ...mine, data: { price: -5 } }), 400);

    assert.equal((await catalog.setMenuItemAvailability({ ...mine, available: false })).available, false);
    assert.equal((await catalog.setMenuItemAvailability({ ...mine, available: true })).available, true);
    await rejectsWith(catalog.updateMenuItem({ ...mine, itemId: 'missing', data: { price: 5 } }), 404);

    const archived = await catalog.archiveMenuItem(mine);
    assert.equal(archived.status, 'archived');
    assert.equal(archived.available, false);
    assert.equal(await catalog.getMenuItem(w.restaurantId, w.pasta), null);
    await rejectsWith(catalog.setMenuItemAvailability({ ...mine, available: true }), 409);
    await rejectsWith(catalog.updateMenuItem({ ...mine, data: { price: 5 } }), 409);
  });

  it('lets only the owner pause and resume orders for their restaurant', async () => {
    const w = await seedWorld();
    assert.equal((await catalog.setAcceptingOrders({ ownerId: w.partnerId, restaurantId: w.restaurantId, accepting: false })).acceptingOrders, false);
    assert.equal((await adminDb().doc(`restaurants/${w.restaurantId}`).get()).data().acceptingOrders, false);
    await rejectsWith(catalog.setAcceptingOrders({ ownerId: w.partner2Id, restaurantId: w.restaurantId, accepting: true }), 403);
    await rejectsWith(catalog.setAcceptingOrders({ ownerId: w.partnerId, restaurantId: w.pausedRestaurantId, accepting: true }), 409);
  });
});
