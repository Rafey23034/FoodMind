const test = require('node:test');
const assert = require('node:assert/strict');
const { EMULATORS_SKIP, suffix, startApi, seedRestaurant, seedItem } = require('./helpers/emulator-api');

test('public catalog routes read active restaurants and menus from Firestore', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const customer = await signUp('customer');
  const partner = await signUp('partner');
  const p = suffix();

  const open = await seedRestaurant(partner.uid, { id: `open-${p}`, name: `Open Grill ${p}`, cuisine: `Zq${p} Grill • Zq${p} Pasta`, acceptingOrders: true });
  const closed = await seedRestaurant(partner.uid, { id: `closed-${p}`, name: `Closed Cafe ${p}`, acceptingOrders: false, avgPrepMinutes: 40 });
  const paused = await seedRestaurant(partner.uid, { id: `paused-${p}`, name: 'Paused', status: 'paused' });
  const other = await seedRestaurant((await signUp('partner')).uid, { id: `other-${p}`, name: `Other ${p}` });

  const pasta = await seedItem(open, partner.uid, {
    id: 'creamy-pasta', name: 'Creamy Pasta', category: 'Pasta', price: 1000, tags: [`zq${p}-creamy`], recommended: true, sortOrder: 20,
    options: [
      { id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true },
      { id: 'truffle', name: 'Truffle', priceDelta: 300, available: false },
    ],
  });
  const burger = await seedItem(open, partner.uid, { id: 'burger', name: 'Burger', category: 'Burgers', sortOrder: 10 });
  await seedItem(open, partner.uid, { id: 'sold-out', name: 'Sold Out', available: false, sortOrder: 30 });
  await seedItem(open, partner.uid, { id: 'archived', name: 'Archived', status: 'archived', available: false });
  // Same dish name and id in another restaurant: ids are unique per restaurant only.
  await seedItem(other, partner.uid, { id: 'burger', name: 'Burger', price: 700 });

  await t.test('every route needs a Firebase identity', async () => {
    for (const path of ['/restaurants', `/restaurants/${open}`, `/restaurants/${open}/menu`, '/menu-items/burger', '/cuisines', '/tags']) {
      const response = await call(path);
      assert.equal(response.status, 401, path);
      assert.equal(response.json.code, 'UNAUTHENTICATED');
    }
  });

  await t.test('lists only active restaurants in the app shape, open ones first', async () => {
    const { status, json } = await call('/restaurants', { token: customer.token });
    assert.equal(status, 200);
    const ids = json.restaurants.map(restaurant => restaurant.id);
    assert.ok(ids.includes(open) && ids.includes(closed) && ids.includes(other));
    assert.ok(!ids.includes(paused));
    assert.ok(ids.indexOf(open) < ids.indexOf(closed));
    assert.deepEqual(json.restaurants.find(restaurant => restaurant.id === open), {
      id: open, name: `Open Grill ${p}`, description: 'Fictional', phone: '+920000000001', email: null, address: 'Fictional Plaza', city: '',
      cuisine: `Zq${p} Grill • Zq${p} Pasta`, rating: 4.5, reviewCount: 2, deliveryFee: 150, avgPrepMinutes: 30, prepTimeLabel: '25-35 min',
      isOpen: true, status: 'active', location: { lat: 31.52, lng: 74.35 }, hours: [], logoUrl: null, coverUrl: null, imageRef: null, symbol: '🍽️',
    });
    assert.equal(json.restaurants.find(restaurant => restaurant.id === closed).avgPrepMinutes, 40);
    assert.equal(json.restaurants.find(restaurant => restaurant.id === closed).isOpen, false);
  });

  await t.test('every role can browse; detail 404s for paused or unknown restaurants and 400s for malformed ids', async () => {
    assert.equal((await call(`/restaurants/${open}`, { token: partner.token })).status, 200);
    assert.equal((await call(`/restaurants/${paused}`, { token: customer.token })).status, 404);
    assert.equal((await call(`/restaurants/missing-${p}`, { token: customer.token })).status, 404);
    assert.equal((await call(`/restaurants/${paused}/menu`, { token: customer.token })).status, 404);
    const malformed = await call('/restaurants/a%2Fb', { token: customer.token });
    assert.equal(malformed.status, 400);
    assert.equal(malformed.json.code, 'INVALID_ID');
  });

  await t.test('menu: active items in sort order, sold out flagged, archived hidden, unavailable add-ons hidden', async () => {
    const { json } = await call(`/restaurants/${open}/menu`, { token: customer.token });
    assert.equal(json.restaurant.id, open);
    assert.deepEqual(json.items.map(item => item.id), ['burger', 'creamy-pasta', 'sold-out']);
    const creamy = json.items.find(item => item.id === pasta);
    assert.equal(creamy.dishId, pasta);
    assert.equal(creamy.restaurantId, open);
    assert.equal(creamy.restaurant, `Open Grill ${p}`);
    assert.equal(creamy.price, 1000);
    assert.equal(creamy.isRecommended, true);
    assert.equal(creamy.isAvailable, true);
    assert.equal(creamy.symbol, '🍝');
    assert.deepEqual(creamy.options, [{ id: 'extra-chicken', name: 'Extra Chicken', priceDelta: 200, available: true }]);
    assert.equal(json.items.find(item => item.id === 'sold-out').isAvailable, false);
  });

  await t.test('duplicate dish names and ids in two restaurants stay separate', async () => {
    const first = await call(`/menu-items/${burger}?restaurantId=${open}`, { token: customer.token });
    const second = await call(`/menu-items/${burger}?restaurantId=${other}`, { token: customer.token });
    assert.equal(first.json.item.price, 500);
    assert.equal(first.json.item.restaurantId, open);
    assert.equal(second.json.item.price, 700);
    assert.equal(second.json.item.restaurantId, other);
    const scoped = await call(`/restaurants/${other}/menu-items/${burger}`, { token: customer.token });
    assert.equal(scoped.json.item.price, 700);
    assert.equal((await call(`/menu-items/${burger}?restaurantId=${paused}`, { token: customer.token })).status, 404);
  });

  await t.test('menu item lookup without a restaurant finds the item; archived and unknown items are 404', async () => {
    const found = await call('/menu-items/creamy-pasta', { token: customer.token });
    assert.equal(found.status, 200);
    assert.ok(found.json.item.restaurantId);
    assert.equal((await call(`/menu-items/archived?restaurantId=${open}`, { token: customer.token })).status, 404);
    assert.equal((await call(`/menu-items/nope-${p}`, { token: customer.token })).status, 404);
  });

  await t.test('cuisines and tags are derived from the active catalog', async () => {
    const cuisines = (await call('/cuisines', { token: customer.token })).json.cuisines;
    assert.ok(cuisines.some(cuisine => cuisine.name === `Zq${p} Grill` && cuisine.id === `zq${p}-grill`));
    assert.ok(cuisines.some(cuisine => cuisine.name === `Zq${p} Pasta`));
    const tags = (await call('/tags', { token: customer.token })).json.tags;
    assert.ok(tags.some(tag => tag.name === `zq${p}-creamy`));
  });
});
