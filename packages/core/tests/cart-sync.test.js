'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { configureStore } = require('@reduxjs/toolkit');
const { configureCoreRedux } = require('../src/redux/deps');
const auth = require('../src/redux/authSlice');
const cart = require('../src/redux/cartSlice');
const { loadServerCart } = require('../src/redux/thunks/customer');
const { attachCartSync } = require('../src/redux/cartSync');
const { makeCartItem, findDish } = require('../src/domain/catalog');

const pasta = (quantity = 1) => makeCartItem(findDish('creamy-pasta'), quantity);
const burger = (quantity = 1) => makeCartItem(findDish('zinger-burger'), quantity);
const customer = { id: 'uid-1', email: 'a@food.test', role: 'customer', name: 'Cara' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// A store with the real auth and cart reducers and a fake API client that records what it is asked to save.
function setup({ server = { items: [], note: '', voucherId: null }, failGet = false } = {}) {
  const calls = { get: 0, saved: [] };
  configureCoreRedux({
    api: {
      cart: {
        get: async () => { calls.get += 1; if (failGet) throw new Error('offline'); return { cart: server }; },
        save: async body => { calls.saved.push(body); return { cart: body }; },
      },
    },
    hasApiSession: () => true,
  });
  const store = configureStore({ reducer: { auth: auth.reducer, cart: cart.reducer } });
  store.dispatch(auth.login(customer));
  return { store, calls };
}

test('loading adopts a saved server cart (lines, note, voucher) and turns saving on', async () => {
  const { store, calls } = setup({ server: { items: [{ ...cart.selectServerCart({ cart: { items: [pasta(2)] } }).items[0] }], note: 'Call on arrival', voucherId: 'v1' } });
  assert.equal(store.getState().cart.synced, false);
  await store.dispatch(loadServerCart());
  const state = store.getState().cart;
  assert.deepEqual(state.items.map(item => [item.dishId, item.quantity, item.restaurantId]), [['creamy-pasta', 2, 'urban-bites']]);
  assert.equal(state.note, 'Call on arrival');
  assert.equal(state.voucherId, 'v1');
  assert.equal(state.synced, true);
  assert.equal(calls.saved.length, 0, 'adopting the server cart is not echoed back');
});

test('an empty server cart keeps the cart already on this device and uploads it', async () => {
  const { store, calls } = setup();
  store.dispatch(cart.addItem(burger(3)));
  await store.dispatch(loadServerCart());
  assert.deepEqual(store.getState().cart.items.map(item => item.dishId), ['zinger-burger']);
  assert.equal(calls.saved.length, 1);
  assert.equal(calls.saved[0].items[0].quantity, 3);
  assert.equal(store.getState().cart.synced, true);
});

test('a failed read changes nothing and keeps saving off, so a good server cart is never overwritten', async () => {
  const { store, calls } = setup({ failGet: true });
  store.dispatch(cart.addItem(burger()));
  assert.equal(await store.dispatch(loadServerCart()), null);
  assert.equal(store.getState().cart.synced, false);
  assert.equal(store.getState().cart.items.length, 1);
  const detach = attachCartSync(store, { delayMs: 5 });
  store.dispatch(cart.addItem(pasta()));
  await wait(40);
  assert.equal(calls.saved.length, 0);
  detach();
});

test('after the first load, cart changes are saved together (debounced) with the latest cart', async () => {
  const { store, calls } = setup();
  const detach = attachCartSync(store, { delayMs: 15 });
  store.dispatch(cart.addItem(pasta()));
  await wait(40);
  assert.equal(calls.saved.length, 0, 'nothing is saved before the cart has been loaded');

  await store.dispatch(loadServerCart());
  const afterLoad = calls.saved.length;
  store.dispatch(cart.addItem(burger()));
  store.dispatch(cart.changeQuantity({ id: 'zinger-burger', amount: 1 }));
  store.dispatch(cart.setCartNote('Leave at doorstep'));
  await wait(60);
  assert.equal(calls.saved.length, afterLoad + 1, 'one request for three quick changes');
  const last = calls.saved.at(-1);
  assert.deepEqual(last.items.map(item => [item.dishId, item.quantity]), [['creamy-pasta', 1], ['zinger-burger', 2]]);
  assert.equal(last.note, 'Leave at doorstep');

  store.dispatch(cart.clearCart());
  await wait(60);
  assert.deepEqual(calls.saved.at(-1).items, [], 'an emptied cart (for example after checkout) is saved too');
  detach();
});

test('switching accounts stops saving until the new account has loaded its cart', async () => {
  const { store, calls } = setup();
  const detach = attachCartSync(store, { delayMs: 15 });
  await store.dispatch(loadServerCart());
  store.dispatch(cart.addItem(pasta()));
  store.dispatch(auth.logout());
  store.dispatch(auth.login({ ...customer, id: 'uid-2', email: 'b@food.test' }));
  await wait(50);
  assert.equal(store.getState().cart.synced, false);
  const before = calls.saved.length;
  store.dispatch(cart.addItem(burger()));
  await wait(50);
  assert.equal(calls.saved.length, before, 'the second account is not saved until its cart is loaded');
  detach();
});

test('flush() sends a pending change at once (the app is going to the background)', async () => {
  const { store, calls } = setup();
  const detach = attachCartSync(store, { delayMs: 10000 });
  await store.dispatch(loadServerCart());
  store.dispatch(cart.addItem(pasta()));
  assert.equal(calls.saved.length, 0);
  await detach.flush();
  assert.equal(calls.saved.length, 1);
  detach();
});

test('only display fields are sent, within the API limits', () => {
  const huge = { ...pasta(150), name: 'N'.repeat(300), price: 1050.4, rating: undefined, extra: 'ignored', symbol: undefined };
  const body = cart.selectServerCart({ cart: { items: [huge], note: 'n'.repeat(5), voucherId: null } });
  const line = body.items[0];
  assert.equal(line.quantity, 99);
  assert.equal(line.name.length, 120);
  assert.equal(line.price, 1050);
  assert.equal(line.rating, null);
  assert.equal(line.symbol, null);
  assert.ok(!('extra' in line));
});
