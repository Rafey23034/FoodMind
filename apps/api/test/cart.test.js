const test = require('node:test');
const assert = require('node:assert/strict');
const { EMULATORS_SKIP, startApi } = require('./helpers/emulator-api');

const line = (over = {}) => ({
  id: 'creamy-pasta', dishId: 'creamy-pasta', restaurantId: 'urban-bites', restaurant: 'Urban Bites', name: 'Creamy Chicken Pasta',
  subtitle: 'Pasta', option: 'Regular', optionIds: [], price: 1050, rating: 4.8, symbol: 'P', quantity: 2, ...over,
});

test('the cart is for signed-in customers only', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const partner = await signUp('partner', 'Pat Partner');
  assert.equal((await call('/cart')).status, 401);
  assert.equal((await call('/cart', { method: 'PUT', body: { items: [] } })).status, 401);
  assert.equal((await call('/cart', { token: partner.token })).status, 403);
  assert.equal((await call('/cart', { method: 'PUT', token: partner.token, body: { items: [] } })).status, 403);
});

test('a new customer has an empty cart; saving replaces it and it reads back unchanged', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer', 'Cara Cart');
  const empty = await call('/cart', { token: cara.token });
  assert.equal(empty.status, 200);
  assert.deepEqual({ ...empty.json.cart, updatedAt: null }, { items: [], note: '', voucherId: null, updatedAt: null });

  const saved = await call('/cart', { method: 'PUT', token: cara.token, body: { items: [line(), line({ id: 'zinger-burger', dishId: 'zinger-burger', name: 'Zinger Burger', price: 790, quantity: 1 })], note: 'Call on arrival', voucherId: 'v-1' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.cart.items.length, 2);
  assert.equal(saved.json.cart.note, 'Call on arrival');
  assert.equal(saved.json.cart.voucherId, 'v-1');
  assert.ok(saved.json.cart.updatedAt);

  const read = (await call('/cart', { token: cara.token })).json.cart;
  assert.deepEqual(read.items.map(item => [item.id, item.quantity, item.price]), [['creamy-pasta', 2, 1050], ['zinger-burger', 1, 790]]);
  assert.equal(read.note, 'Call on arrival');

  const replaced = await call('/cart', { method: 'PUT', token: cara.token, body: { items: [line({ quantity: 5 })] } });
  assert.deepEqual(replaced.json.cart.items.map(item => item.quantity), [5]);
  assert.equal(replaced.json.cart.note, '');
  assert.equal(replaced.json.cart.voucherId, null);
});

test('each customer sees only their own cart, and clearing empties it', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer', 'Cara Cart');
  const omar = await signUp('customer', 'Omar Other');
  await call('/cart', { method: 'PUT', token: cara.token, body: { items: [line()] } });
  assert.deepEqual((await call('/cart', { token: omar.token })).json.cart.items, []);

  const cleared = await call('/cart', { method: 'DELETE', token: cara.token });
  assert.equal(cleared.status, 200);
  assert.deepEqual(cleared.json.cart.items, []);
  assert.deepEqual((await call('/cart', { token: cara.token })).json.cart.items, []);
});

test('an invalid cart is refused and the saved one is kept', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer', 'Cara Cart');
  await call('/cart', { method: 'PUT', token: cara.token, body: { items: [line()] } });
  const bad = [
    { items: 'nope' },
    { items: [line({ quantity: 0 })] },
    { items: [line({ quantity: 100 })] },
    { items: [line({ price: -1 })] },
    { items: [line({ name: 'x'.repeat(200) })] },
    { items: Array.from({ length: 51 }, (_, index) => line({ id: `d${index}` })) },
    { items: [line(), line({ id: 'spice', dishId: 'spice', restaurantId: 'spice-route' })] },
    { items: [], note: 'n'.repeat(301) },
  ];
  for (const body of bad) {
    const response = await call('/cart', { method: 'PUT', token: cara.token, body });
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 80));
  }
  const mixed = await call('/cart', { method: 'PUT', token: cara.token, body: bad[6] });
  assert.equal(mixed.json.code, 'CART_MIXED_RESTAURANTS');
  assert.deepEqual((await call('/cart', { token: cara.token })).json.cart.items.map(item => item.id), ['creamy-pasta']);
});

test('only the known cart fields are stored', { skip: EMULATORS_SKIP }, async t => {
  const { call, signUp } = await startApi(t);
  const cara = await signUp('customer', 'Cara Cart');
  const saved = await call('/cart', { method: 'PUT', token: cara.token, body: { items: [{ ...line(), isAdmin: true, total: 1 }], userId: 'someone-else', role: 'partner' } });
  assert.equal(saved.status, 200);
  assert.ok(!('isAdmin' in saved.json.cart.items[0]));
  assert.ok(!('total' in saved.json.cart.items[0]));
  assert.ok(!('userId' in saved.json.cart));
});
